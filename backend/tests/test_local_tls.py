import ipaddress
import plistlib
from datetime import timedelta

import pytest
from cryptography import x509
from cryptography.x509.verification import PolicyBuilder, Store, VerificationError

from app.local_tls import ca_der, ca_profile, ensure_local_tls
from tests.conftest import DEFAULT_NOW

HOSTS = ["garden-laptop.local", "192.168.1.30"]


def load(path) -> x509.Certificate:
    return x509.load_pem_x509_certificate(path.read_bytes())


def verify(directory, name: str):
    store = Store([load(directory / "ca.crt")])
    verifier = PolicyBuilder().store(store).time(DEFAULT_NOW).build_server_verifier(
        x509.DNSName(name) if not name[0].isdigit() else x509.IPAddress(ipaddress.ip_address(name))
    )
    return verifier.verify(load(directory / "server.crt"), [])


def test_the_server_certificate_is_valid_for_the_laptops_names_only(tmp_path):
    ensure_local_tls(tmp_path, HOSTS, DEFAULT_NOW)

    verify(tmp_path, "garden-laptop.local")
    verify(tmp_path, "192.168.1.30")
    verify(tmp_path, "localhost")
    with pytest.raises(VerificationError):
        verify(tmp_path, "other-laptop.local")


def test_the_authority_can_only_vouch_for_local_names_and_private_addresses(tmp_path):
    ensure_local_tls(tmp_path, HOSTS, DEFAULT_NOW)

    constraints = load(tmp_path / "ca.crt").extensions.get_extension_for_class(x509.NameConstraints)
    assert constraints.critical
    assert {name.value for name in constraints.value.permitted_subtrees if isinstance(name, x509.DNSName)} == {
        "localhost", "local"}
    assert ipaddress.ip_network("192.168.0.0/16") in {
        name.value for name in constraints.value.permitted_subtrees if isinstance(name, x509.IPAddress)}


def test_public_names_are_left_out(tmp_path, caplog):
    ensure_local_tls(tmp_path, ["example.com", "8.8.8.8", "garden-laptop.local"], DEFAULT_NOW)

    names = load(tmp_path / "server.crt").extensions.get_extension_for_class(x509.SubjectAlternativeName).value
    assert {str(name.value) for name in names} == {"localhost", "127.0.0.1", "garden-laptop.local"}
    assert sum("[local_tls] skipped" in message for message in caplog.messages) == 2


def test_the_authority_and_secret_are_kept_and_the_server_certificate_follows_the_names(tmp_path):
    secret = ensure_local_tls(tmp_path, HOSTS, DEFAULT_NOW)
    ca, server = (tmp_path / "ca.crt").read_bytes(), (tmp_path / "server.crt").read_bytes()

    assert ensure_local_tls(tmp_path, HOSTS, DEFAULT_NOW) == secret
    assert (tmp_path / "server.crt").read_bytes() == server

    ensure_local_tls(tmp_path, [*HOSTS, "10.0.0.9"], DEFAULT_NOW)
    assert (tmp_path / "ca.crt").read_bytes() == ca and (tmp_path / "server.crt").read_bytes() != server
    verify(tmp_path, "10.0.0.9")


def test_a_server_certificate_near_its_end_is_remade(tmp_path):
    ensure_local_tls(tmp_path, HOSTS, DEFAULT_NOW)
    before = load(tmp_path / "server.crt")
    assert before.not_valid_after_utc - before.not_valid_before_utc <= timedelta(days=825)

    ensure_local_tls(tmp_path, HOSTS, DEFAULT_NOW + timedelta(days=380))

    assert load(tmp_path / "server.crt").serial_number != before.serial_number


def test_keys_and_the_secret_are_readable_by_the_owner_only(tmp_path):
    secret = ensure_local_tls(tmp_path, HOSTS, DEFAULT_NOW)

    for name in ("ca.key", "server.key", "ingress-secret"):
        assert (tmp_path / name).stat().st_mode & 0o077 == 0, name
    assert len(secret) >= 40


def test_the_ios_profile_carries_the_authority(tmp_path):
    ensure_local_tls(tmp_path, HOSTS, DEFAULT_NOW)

    profile = plistlib.loads(ca_profile(tmp_path))

    [payload] = profile["PayloadContent"]
    assert payload["PayloadType"] == "com.apple.security.root" and payload["PayloadContent"] == ca_der(tmp_path)
    assert profile["PayloadType"] == "Configuration"
