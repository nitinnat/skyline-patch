import ipaddress
import logging
import os
import plistlib
import re
import secrets
import uuid
from datetime import datetime, timedelta
from pathlib import Path

from cryptography import x509
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

logger = logging.getLogger(__name__)

CA_NAME = "Garden Game local CA"
CA_LIFETIME = timedelta(days=3650)
CA_WARN_BEFORE = timedelta(days=180)
# Apple refuses server certificates valid for longer than 825 days; reissued when a month is left.
SERVER_LIFETIME = timedelta(days=397)
RENEW_BEFORE = timedelta(days=30)
PRIVATE_NETWORKS = tuple(ipaddress.ip_network(network) for network in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))
LOCAL_NAME = re.compile(r"^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+local$")
# Name constraints: a phone that honours them, as current iOS and Android do, trusts this authority only for the
# laptop's own kinds of names, never a public site. A client may ignore constraints on a trust anchor it installed
# itself, so the CA key stays in the backend's own volume and never reaches the network-facing frontend.
PERMITTED = [
    x509.DNSName("localhost"),
    x509.DNSName("local"),
    x509.IPAddress(ipaddress.ip_network("127.0.0.0/8")),
    *(x509.IPAddress(network) for network in PRIVATE_NETWORKS),
]


def usable_hosts(hosts: list[str]) -> list[str]:
    """LAN_HOSTS as the certificate and the phone's QR code both use them: .local names and private IPv4 addresses
    inside the CA's constraints, lower case, each once, in the order given."""
    usable: list[str] = []
    for host in (host.strip().lower() for host in hosts if host.strip()):
        try:
            address = ipaddress.ip_address(host)
        except ValueError:
            ok = LOCAL_NAME.fullmatch(host) is not None
        else:
            ok = any(address in network for network in PRIVATE_NETWORKS)
        if not ok:
            logger.warning("[local_tls] skipped %s: only .local names and private IPv4 addresses are allowed", host)
        elif host not in usable:
            usable.append(host)
    return usable


def san_names(hosts: list[str]) -> list[x509.GeneralName]:
    names: list[x509.GeneralName] = [x509.DNSName("localhost"), x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]
    for host in usable_hosts(hosts):
        try:
            names.append(x509.IPAddress(ipaddress.ip_address(host)))
        except ValueError:
            names.append(x509.DNSName(host))
    return names


def publish(path: Path, data: bytes, private: bool) -> None:
    """Readers never see half a file: it is written beside its place and renamed over it."""
    staged = path.with_name(f".{path.name}.new")
    staged.unlink(missing_ok=True)
    staged.touch(mode=0o600 if private else 0o644)
    staged.write_bytes(data)
    os.replace(staged, path)


def new_key() -> ec.EllipticCurvePrivateKey:
    return ec.generate_private_key(ec.SECP256R1())


def pem_key(key: ec.EllipticCurvePrivateKey) -> bytes:
    return key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())


def make_ca(ca_dir: Path, now: datetime) -> tuple[ec.EllipticCurvePrivateKey, x509.Certificate]:
    key = new_key()
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, CA_NAME)])
    cert = (
        x509.CertificateBuilder()
        .subject_name(name).issuer_name(name).public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(days=1)).not_valid_after(now + CA_LIFETIME)
        .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
        .add_extension(x509.KeyUsage(False, False, False, False, False, True, True, False, False), critical=True)
        .add_extension(x509.NameConstraints(permitted_subtrees=PERMITTED, excluded_subtrees=None), critical=True)
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
        .sign(key, hashes.SHA256())
    )
    publish(ca_dir / "ca.key", pem_key(key), private=True)
    publish(ca_dir / "ca.crt", cert.public_bytes(serialization.Encoding.PEM), private=False)
    logger.info("[local_tls] made a local certificate authority")
    return key, cert


def load_ca(ca_dir: Path, now: datetime) -> tuple[ec.EllipticCurvePrivateKey, x509.Certificate]:
    if not (ca_dir / "ca.key").exists() or not (ca_dir / "ca.crt").exists():
        return make_ca(ca_dir, now)
    key = serialization.load_pem_private_key((ca_dir / "ca.key").read_bytes(), password=None)
    cert = x509.load_pem_x509_certificate((ca_dir / "ca.crt").read_bytes())
    if cert.not_valid_after_utc - now < CA_WARN_BEFORE:
        logger.warning("[local_tls] the local CA expires on %s: replace it as the README says, and trust the new one "
                       "on each phone", cert.not_valid_after_utc.date())
    return key, cert


def server_is_current(tls_dir: Path, ca: x509.Certificate, names: list[x509.GeneralName], now: datetime) -> bool:
    """The published pair still serves: issued by the CA in use, for exactly these names, not near its end, and the
    key matches the certificate."""
    if not (tls_dir / "server.crt").exists() or not (tls_dir / "server.key").exists():
        return False
    cert = x509.load_pem_x509_certificate((tls_dir / "server.crt").read_bytes())
    key = serialization.load_pem_private_key((tls_dir / "server.key").read_bytes(), password=None)
    try:
        cert.verify_directly_issued_by(ca)
    except (ValueError, TypeError, InvalidSignature):
        return False
    current = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
    return (
        set(current) == set(names)
        and cert.not_valid_after_utc - now > RENEW_BEFORE
        and cert.public_key() == key.public_key()
    )


def ensure_local_tls(ca_dir: Path, tls_dir: Path, hosts: list[str], now: datetime) -> str:
    """Makes, once, a local certificate authority in the backend-only `ca_dir`, and in the shared `tls_dir` a server
    certificate for the laptop's network names, remade when the names or the CA change or it nears its end, plus
    the secret the frontend's loopback listener proves itself with. Nothing of it is in the repository. Runs at
    start-up and periodically; the frontend reloads the pair when it changes. Returns that secret."""
    ca_dir.mkdir(parents=True, exist_ok=True)
    tls_dir.mkdir(parents=True, exist_ok=True)
    ca_key, ca = load_ca(ca_dir, now)
    names = san_names(hosts)
    if not server_is_current(tls_dir, ca, names, now):
        key = new_key()
        cert = (
            x509.CertificateBuilder()
            .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Garden Game")]))
            .issuer_name(ca.subject).public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(days=1)).not_valid_after(now + SERVER_LIFETIME)
            .add_extension(x509.SubjectAlternativeName(names), critical=False)
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
            .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key()), critical=False)
            .sign(ca_key, hashes.SHA256())
        )
        # The frontend reloads when the certificate changes, so the matching key is in place first.
        publish(tls_dir / "server.key", pem_key(key), private=True)
        publish(tls_dir / "server.crt", cert.public_bytes(serialization.Encoding.PEM), private=False)
        logger.info("[local_tls] made a server certificate for %s", ", ".join(str(name.value) for name in names))
    secret_file = tls_dir / "ingress-secret"
    if not secret_file.exists():
        publish(secret_file, secrets.token_urlsafe(32).encode(), private=True)
    return secret_file.read_text().strip()


def ca_certificate(ca_dir: Path) -> x509.Certificate:
    return x509.load_pem_x509_certificate((ca_dir / "ca.crt").read_bytes())


def ca_der(ca_dir: Path) -> bytes:
    return ca_certificate(ca_dir).public_bytes(serialization.Encoding.DER)


def ca_fingerprint(ca_dir: Path) -> str:
    return ":".join(f"{byte:02X}" for byte in ca_certificate(ca_dir).fingerprint(hashes.SHA256()))


def ca_profile(ca_dir: Path) -> bytes:
    """An iOS configuration profile holding the CA, which Settings offers to install."""
    der = ca_der(ca_dir)
    profile_id = str(uuid.uuid5(uuid.NAMESPACE_OID, der.hex()))
    return plistlib.dumps({
        "PayloadContent": [{
            "PayloadType": "com.apple.security.root",
            "PayloadVersion": 1,
            "PayloadIdentifier": f"garden.local-ca.{profile_id}",
            "PayloadUUID": str(uuid.uuid5(uuid.NAMESPACE_URL, der.hex())),
            "PayloadDisplayName": CA_NAME,
            "PayloadContent": der,
        }],
        "PayloadType": "Configuration",
        "PayloadVersion": 1,
        "PayloadIdentifier": f"garden.local-ca-profile.{profile_id}",
        "PayloadUUID": profile_id,
        "PayloadDisplayName": "Garden Game on this Wi-Fi",
        "PayloadDescription": "Lets this device open Garden Game on your laptop privately over HTTPS.",
    })
