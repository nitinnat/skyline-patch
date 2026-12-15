import asyncio
import logging
import os
import re
import struct
from datetime import datetime
from enum import StrEnum

import httpx
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from app.push.models import PushSubscription
from app.push.vapid import authorization, point, unb64url

logger = logging.getLogger(__name__)

# The services browsers subscribe with: Chrome and Android, Firefox, Safari and iOS, Edge. A subscription names the
# address this server posts to, so any other host is refused, when it is stored and again before each send.
PUSH_HOSTS = ("fcm.googleapis.com", "updates.push.services.mozilla.com")
PUSH_DOMAINS = (".push.apple.com", ".notify.windows.com")
# HTTPS on the default port with a plain host name and nothing before it, so no parser reads another host into it.
ENDPOINT = re.compile(r"https://((?:[a-z0-9-]+\.)+[a-z]+)/[!-~]*")
ATTEMPTS = 3
WAITS = (1, 4)
SEND_SECONDS = 10
# A phone that is off for the night is not told the next day about a night that has passed.
TTL_SECONDS = 6 * 3600
RECORD_SIZE = 4096
# Every message is padded to this many bytes before it is sealed, so its size does not tell the push service which
# note it carries.
PADDED = 256


class Sent(StrEnum):
    delivered = "delivered"
    gone = "gone"
    # The service answered no, which trying again will not change. `failed` is no answer, or one that may pass.
    refused = "refused"
    failed = "failed"


def push_host(endpoint: str) -> str | None:
    """The endpoint's host when it is a known push service's, else None."""
    found = ENDPOINT.fullmatch(endpoint)
    if found is None:
        return None
    host = found[1]
    return host if host in PUSH_HOSTS or host.endswith(PUSH_DOMAINS) else None


def subscriber_key(p256dh: str) -> ec.EllipticCurvePublicKey:
    """Raises ValueError unless it is an uncompressed point on P-256."""
    return ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), unb64url(p256dh))


def derive(length: int, salt: bytes, info: bytes, secret: bytes) -> bytes:
    return HKDF(hashes.SHA256(), length, salt, info).derive(secret)


def seal(record: bytes, p256dh: str, auth: str, sender: ec.EllipticCurvePrivateKey, salt: bytes) -> bytes:
    """One aes128gcm record only the subscribed browser can read (RFC 8291). `record` is the message, its 0x02
    delimiter and any padding. A sender key and salt used twice repeat the nonce, so only `encrypt`, which makes
    both afresh, and the check against the RFC's worked example call this."""
    receiver = subscriber_key(p256dh)
    sent_by = point(sender.public_key())
    shared = derive(
        32, unb64url(auth), b"WebPush: info\x00" + point(receiver) + sent_by, sender.exchange(ec.ECDH(), receiver)
    )
    key = derive(16, salt, b"Content-Encoding: aes128gcm\x00", shared)
    nonce = derive(12, salt, b"Content-Encoding: nonce\x00", shared)
    return salt + struct.pack(">IB", RECORD_SIZE, len(sent_by)) + sent_by + AESGCM(key).encrypt(nonce, record, None)


def encrypt(plaintext: bytes, p256dh: str, auth: str) -> bytes:
    """The push service that carries it sees a size that is the same for every note, and nothing else."""
    return seal(
        (plaintext + b"\x02").ljust(PADDED, b"\x00"), p256dh, auth, ec.generate_private_key(ec.SECP256R1()),
        os.urandom(16),
    )


async def send(
    http: httpx.AsyncClient, key: ec.EllipticCurvePrivateKey, subscription: PushSubscription, payload: bytes,
    topic: str, now: datetime, contact: str,
) -> Sent:
    """Posts one encrypted message to the subscription's push service, to that host only and never on to a
    redirect. A refusal that may pass (429, 5xx, no answer in time) is tried ATTEMPTS times in all; 404 or 410 says
    the browser unsubscribed; any other 4xx is a refusal. The log names the host and the status, never the
    endpoint."""
    host = push_host(subscription.endpoint)
    if host is None or httpx.URL(subscription.endpoint).host != host:
        return Sent.gone
    headers = {
        "Authorization": authorization(key, host, now, contact),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        "TTL": str(TTL_SECONDS),
        "Urgency": "normal",
        "Topic": topic,
    }
    body = encrypt(payload, subscription.p256dh, subscription.auth)
    failure = ""
    for attempt in range(ATTEMPTS):
        if attempt:
            await asyncio.sleep(WAITS[attempt - 1])
        try:
            async with asyncio.timeout(SEND_SECONDS):
                answer = await http.post(
                    subscription.endpoint, content=body, headers=headers, timeout=SEND_SECONDS, follow_redirects=False
                )
        except (httpx.HTTPError, TimeoutError) as exc:
            failure = type(exc).__name__
            continue
        if answer.status_code in (404, 410):
            return Sent.gone
        if answer.is_success:
            return Sent.delivered
        failure = f"status {answer.status_code}"
        if answer.status_code != 429 and answer.status_code < 500:
            logger.warning("[push] subscription=%s host=%s refused (%s)", subscription.id, host, failure)
            return Sent.refused
    logger.warning("[push] subscription=%s host=%s not delivered (%s)", subscription.id, host, failure)
    return Sent.failed
