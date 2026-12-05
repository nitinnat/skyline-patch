import ipaddress
import plistlib
from datetime import timedelta

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import serialization
from cryptography.x509.verification import PolicyBuilder, Store, VerificationError

from app.local_tls import ca_der, ca_profile, ensure_local_tls, usable_hosts
from tests.conftest import DEFAULT_NOW

HOSTS = ["garden-laptop.local", "192.168.1.30"]


@pytest.fixture
def dirs(tmp_path):
    return tmp_path / "ca", tmp_path / "tls"


def load(path) -> x509.Certificate:
    return x509.load_pem_x509_certificate(path.read_bytes())


def verify(ca_dir, tls_dir, name: str, now=DEFAULT_NOW):
    store = Store([load(ca_dir / "ca.crt")])
    subject = x509.IPAddress(ipaddress.ip_address(name)) if name[0].isdigit() else x509.DNSName(name)
    verifier = PolicyBuilder().store(store).time(now).build_server_verifier(subject)
    return verifier.verify(load(tls_dir / "server.crt"), [])


def test_the_server_certificate_is_valid_for_the_laptops_names_only(dirs):
    ensure_local_tls(*dirs, HOSTS, DEFAULT_NOW)

    for name in ("garden-laptop.local", "192.168.1.30", "localhost"):
        verify(*dirs, name)
    with pytest.raises(VerificationError):
        verify(*dirs, "other-laptop.local")


def test_a_substituted_authority_does_not_vouch_for_the_laptop(dirs, tmp_path):
    ensure_local_tls(*dirs, HOSTS, DEFAULT_NOW)
    other = tmp_path / "other-ca", tmp_path / "other-tls"
    ensure_local_tls(*other, HOSTS, DEFAULT_NOW)

    with pytest.raises(VerificationError):
        verify(other[0], dirs[1], "garden-laptop.local")


def test_the_signing_key_never_reaches_the_shared_directory(dirs):
    ca_dir, tls_dir = dirs
    ensure_local_tls(ca_dir, tls_dir, HOSTS, DEFAULT_NOW)

    assert sorted(path.name for path in tls_dir.iterdir()) == ["ingress-secret", "server.crt", "server.key"]
    assert sorted(path.name for path in ca_dir.iterdir()) == ["ca.crt", "ca.key"]


def test_the_authority_is_constrained_to_local_names_and_private_addresses(dirs):
    ensure_local_tls(*dirs, HOSTS, DEFAULT_NOW)

    constraints = load(dirs[0] / "ca.crt").extensions.get_extension_for_class(x509.NameConstraints)
    assert constraints.critical
    assert {name.value for name in constraints.value.permitted_subtrees if isinstance(name, x509.DNSName)} == {
        "localhost", "local"}
    assert ipaddress.ip_network("192.168.0.0/16") in {
        name.value for name in constraints.value.permitted_subtrees if isinstance(name, x509.IPAddress)}


@pytest.mark.parametrize(
    ("hosts", "usable"),
    [
        (["Garden-Laptop.LOCAL ", "192.168.1.30", "garden-laptop.local"], ["garden-laptop.local", "192.168.1.30"]),
        (["example.com", "8.8.8.8", "100.64.0.1", "fd00::1", "under_score.local", "-bad.local", "10.0.0.9"],
         ["10.0.0.9"]),
        (["", " "], []),
    ],
)
def test_lan_hosts_are_normalised_to_names_the_authority_can_vouch_for(hosts, usable):
    assert usable_hosts(hosts) == usable


def test_the_first_usable_host_is_on_the_certificate_even_after_unusable_ones(dirs):
    hosts = ["example.com", "fd00::1", "garden-laptop.local"]
    ensure_local_tls(*dirs, hosts, DEFAULT_NOW)

    verify(*dirs, usable_hosts(hosts)[0])
    names = load(dirs[1] / "server.crt").extensions.get_extension_for_class(x509.SubjectAlternativeName).value
    assert {str(name.value) for name in names} == {"localhost", "127.0.0.1", "garden-laptop.local"}


def test_the_authority_and_secret_are_kept_and_the_server_certificate_follows_the_names(dirs):
    ca_dir, tls_dir = dirs
    secret = ensure_local_tls(ca_dir, tls_dir, HOSTS, DEFAULT_NOW)
    ca, server = (ca_dir / "ca.crt").read_bytes(), (tls_dir / "server.crt").read_bytes()

    assert ensure_local_tls(ca_dir, tls_dir, HOSTS, DEFAULT_NOW) == secret
    assert (tls_dir / "server.crt").read_bytes() == server

    ensure_local_tls(ca_dir, tls_dir, [*HOSTS, "10.0.0.9"], DEFAULT_NOW)
    assert (ca_dir / "ca.crt").read_bytes() == ca and (tls_dir / "server.crt").read_bytes() != server
    verify(ca_dir, tls_dir, "10.0.0.9")


def test_a_server_certificate_near_or_past_its_end_is_remade(dirs):
    ensure_local_tls(*dirs, HOSTS, DEFAULT_NOW)
    before = load(dirs[1] / "server.crt")
    assert before.not_valid_after_utc - before.not_valid_before_utc <= timedelta(days=825)

    for later in (timedelta(days=380), timedelta(days=800)):
        ensure_local_tls(*dirs, HOSTS, DEFAULT_NOW + later)
        verify(*dirs, "garden-laptop.local", DEFAULT_NOW + later)
    assert load(dirs[1] / "server.crt").serial_number != before.serial_number


def test_a_replaced_authority_gets_a_new_server_certificate(dirs):
    ca_dir, tls_dir = dirs
    ensure_local_tls(ca_dir, tls_dir, HOSTS, DEFAULT_NOW)
    old = (tls_dir / "server.crt").read_bytes()

    for name in ("ca.key", "ca.crt"):
        (ca_dir / name).unlink()
    ensure_local_tls(ca_dir, tls_dir, HOSTS, DEFAULT_NOW)

    assert (tls_dir / "server.crt").read_bytes() != old
    verify(ca_dir, tls_dir, "garden-laptop.local")


def test_a_key_that_does_not_match_its_certificate_is_remade(dirs):
    ca_dir, tls_dir = dirs
    ensure_local_tls(ca_dir, tls_dir, HOSTS, DEFAULT_NOW)
    spare = tls_dir.with_name("spare")
    ensure_local_tls(ca_dir, spare, HOSTS, DEFAULT_NOW)
    (tls_dir / "server.key").write_bytes((spare / "server.key").read_bytes())

    ensure_local_tls(ca_dir, tls_dir, HOSTS, DEFAULT_NOW)

    key = serialization.load_pem_private_key((tls_dir / "server.key").read_bytes(), password=None)
    assert load(tls_dir / "server.crt").public_key() == key.public_key()


def test_a_nearly_expired_authority_is_reported(dirs, caplog):
    ensure_local_tls(*dirs, HOSTS, DEFAULT_NOW)

    ensure_local_tls(*dirs, HOSTS, DEFAULT_NOW + timedelta(days=3650 - 100))

    assert any("the local CA expires on" in message for message in caplog.messages)


def test_keys_and_the_secret_are_readable_by_the_owner_only_and_nothing_is_left_half_written(dirs):
    ca_dir, tls_dir = dirs
    secret = ensure_local_tls(ca_dir, tls_dir, HOSTS, DEFAULT_NOW)

    for path in (ca_dir / "ca.key", tls_dir / "server.key", tls_dir / "ingress-secret"):
        assert path.stat().st_mode & 0o077 == 0, path
    assert not [path for path in [*ca_dir.iterdir(), *tls_dir.iterdir()] if path.name.endswith(".new")]
    assert len(secret) >= 40


def test_the_ios_profile_carries_the_authority(dirs):
    ensure_local_tls(*dirs, HOSTS, DEFAULT_NOW)

    profile = plistlib.loads(ca_profile(dirs[0]))

    [payload] = profile["PayloadContent"]
    assert payload["PayloadType"] == "com.apple.security.root" and payload["PayloadContent"] == ca_der(dirs[0])
    assert profile["PayloadType"] == "Configuration"
