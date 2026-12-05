import ipaddress
import logging
import plistlib
import secrets
import uuid
from datetime import datetime, timedelta
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

logger = logging.getLogger(__name__)

CA_NAME = "Garden Game local CA"
CA_LIFETIME = timedelta(days=3650)
# Apple refuses server certificates valid for longer than 825 days; reissued when a month is left.
SERVER_LIFETIME = timedelta(days=397)
RENEW_BEFORE = timedelta(days=30)
# The CA can only vouch for the laptop's own names and private addresses, so a leaked key cannot impersonate
# any public site to a phone that trusts it.
PERMITTED = [
    x509.DNSName("localhost"),
    x509.DNSName("local"),
    *(x509.IPAddress(ipaddress.ip_network(network)) for network in ("127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12",
                                                                   "192.168.0.0/16")),
]


def lan_names(hosts: list[str]) -> list[x509.GeneralName]:
    names: list[x509.GeneralName] = [x509.DNSName("localhost"), x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]
    for host in hosts:
        try:
            address = ipaddress.ip_address(host)
        except ValueError:
            if host.endswith(".local"):
                names.append(x509.DNSName(host))
            else:
                logger.warning("[local_tls] skipped %s: only .local names and private addresses are allowed", host)
            continue
        if address.is_private:
            names.append(x509.IPAddress(address))
        else:
            logger.warning("[local_tls] skipped %s: not a private address", host)
    return names


def write_private(path: Path, data: bytes) -> None:
    path.touch(mode=0o600, exist_ok=True)
    path.write_bytes(data)


def new_key() -> ec.EllipticCurvePrivateKey:
    return ec.generate_private_key(ec.SECP256R1())


def pem_key(key: ec.EllipticCurvePrivateKey) -> bytes:
    return key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())


def make_ca(directory: Path, now: datetime) -> tuple[ec.EllipticCurvePrivateKey, x509.Certificate]:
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
    write_private(directory / "ca.key", pem_key(key))
    (directory / "ca.crt").write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    logger.info("[local_tls] made a local certificate authority")
    return key, cert


def load_ca(directory: Path, now: datetime) -> tuple[ec.EllipticCurvePrivateKey, x509.Certificate]:
    if not (directory / "ca.key").exists() or not (directory / "ca.crt").exists():
        return make_ca(directory, now)
    key = serialization.load_pem_private_key((directory / "ca.key").read_bytes(), password=None)
    return key, x509.load_pem_x509_certificate((directory / "ca.crt").read_bytes())


def server_is_current(path: Path, names: list[x509.GeneralName], now: datetime) -> bool:
    if not path.exists():
        return False
    cert = x509.load_pem_x509_certificate(path.read_bytes())
    current = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
    return set(current) == set(names) and cert.not_valid_after_utc - now > RENEW_BEFORE


def ensure_local_tls(directory: Path, hosts: list[str], now: datetime) -> str:
    """Makes, once, a local certificate authority, and a server certificate for the laptop's network names that is
    remade when they change or it nears expiry; and the secret the frontend's loopback listener proves itself with.
    All of it lives in a data volume, never in the repository. Returns that secret."""
    directory.mkdir(parents=True, exist_ok=True)
    ca_key, ca = load_ca(directory, now)
    names = lan_names(hosts)
    if not server_is_current(directory / "server.crt", names, now):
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
        write_private(directory / "server.key", pem_key(key))
        (directory / "server.crt").write_bytes(cert.public_bytes(serialization.Encoding.PEM))
        logger.info("[local_tls] made a server certificate for %s", ", ".join(str(name.value) for name in names))
    secret_file = directory / "ingress-secret"
    if not secret_file.exists():
        write_private(secret_file, secrets.token_urlsafe(32).encode())
    return secret_file.read_text().strip()


def ca_der(directory: Path) -> bytes:
    return x509.load_pem_x509_certificate((directory / "ca.crt").read_bytes()).public_bytes(serialization.Encoding.DER)


def ca_fingerprint(directory: Path) -> str:
    digest = x509.load_pem_x509_certificate((directory / "ca.crt").read_bytes()).fingerprint(hashes.SHA256())
    return ":".join(f"{byte:02X}" for byte in digest)


def ca_profile(directory: Path) -> bytes:
    """An iOS configuration profile holding the CA, which Settings offers to install."""
    der = ca_der(directory)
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
