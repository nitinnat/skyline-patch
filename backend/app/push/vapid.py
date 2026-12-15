import base64
import json
import logging
from datetime import datetime, timedelta
from functools import cache
from pathlib import Path

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature

from app.local_tls import new_key, pem_key, publish

logger = logging.getLogger(__name__)

KEY_FILE = "push-vapid.key"
# A push service refuses a token that runs for more than a day.
TOKEN_LIFETIME = timedelta(hours=12)


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def unb64url(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def point(key: ec.EllipticCurvePublicKey) -> bytes:
    return key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


@cache
def vapid_key(directory: Path) -> ec.EllipticCurvePrivateKey:
    """The key this server signs its pushes with (RFC 8292), made the first time a device asks about notifications
    and kept beside the local CA's key, in the volume only the backend mounts. A browser subscribes to its public
    half, so replacing the file ends every subscription."""
    path = directory / KEY_FILE
    if not path.exists():
        directory.mkdir(parents=True, exist_ok=True)
        publish(path, pem_key(new_key()), private=True)
        logger.info("[push] made the notification signing key")
    return serialization.load_pem_private_key(path.read_bytes(), password=None)


def public_key(key: ec.EllipticCurvePrivateKey) -> str:
    return b64url(point(key.public_key()))


def authorization(key: ec.EllipticCurvePrivateKey, host: str, now: datetime, contact: str) -> str:
    """The Authorization header for one push service: a token only this server could sign, good for that service
    alone."""
    claims = {"aud": f"https://{host}", "exp": int((now + TOKEN_LIFETIME).timestamp()), "sub": contact}
    signed = ".".join(
        b64url(json.dumps(part, separators=(",", ":")).encode()) for part in ({"typ": "JWT", "alg": "ES256"}, claims)
    )
    r, s = decode_dss_signature(key.sign(signed.encode(), ec.ECDSA(hashes.SHA256())))
    return f"vapid t={signed}.{b64url(r.to_bytes(32) + s.to_bytes(32))}, k={public_key(key)}"
