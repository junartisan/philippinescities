import base64
import hashlib
import hmac
import io
import json
import re
import secrets

import pyotp
import qrcode
from cryptography.fernet import Fernet, InvalidToken
from qrcode.image.svg import SvgPathImage

from app.config import settings

ISSUER = "Philippines Cities"
RECOVERY_CODE_COUNT = 8


def _fernet() -> Fernet:
    digest = hashlib.sha256(f"totp:{settings.secret_key}".encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def new_totp_secret() -> str:
    return pyotp.random_base32()


def provisioning_uri(secret: str, email: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name=ISSUER)


def provisioning_qr_data_url(uri: str) -> str:
    image = qrcode.make(uri, image_factory=SvgPathImage, box_size=10, border=2)
    buffer = io.BytesIO()
    image.save(buffer)
    encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
    return f"data:image/svg+xml;base64,{encoded}"


def encrypt_totp_secret(secret: str) -> str:
    return _fernet().encrypt(secret.encode("utf-8")).decode("ascii")


def decrypt_totp_secret(value: str | None) -> str | None:
    if not value:
        return None
    try:
        return _fernet().decrypt(value.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError, TypeError):
        return None


def _normalize_totp_code(value: str) -> str:
    return re.sub(r"\D", "", value or "")


def verify_totp_code(secret: str, code: str) -> bool:
    normalized = _normalize_totp_code(code)
    if len(normalized) != 6:
        return False
    return pyotp.TOTP(secret).verify(normalized, valid_window=1)


def _normalize_recovery_code(value: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", (value or "").upper())


def _hash_recovery_code(value: str) -> str:
    normalized = _normalize_recovery_code(value)
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def generate_recovery_codes() -> list[str]:
    codes: list[str] = []
    for _ in range(RECOVERY_CODE_COUNT):
        raw = secrets.token_hex(8).upper()
        codes.append("-".join(raw[index : index + 4] for index in range(0, 16, 4)))
    return codes


def encode_recovery_codes(codes: list[str]) -> str:
    return json.dumps([_hash_recovery_code(code) for code in codes], separators=(",", ":"))


def consume_recovery_code(stored: str | None, code: str) -> tuple[bool, str | None]:
    if not stored:
        return False, stored
    normalized = _normalize_recovery_code(code)
    if not normalized:
        return False, stored
    try:
        hashes = json.loads(stored)
    except (TypeError, ValueError):
        return False, stored
    if not isinstance(hashes, list):
        return False, stored
    target = _hash_recovery_code(normalized)
    matched = False
    remaining: list[str] = []
    for item in hashes:
        if isinstance(item, str) and hmac.compare_digest(item, target) and not matched:
            matched = True
            continue
        if isinstance(item, str):
            remaining.append(item)
    if not matched:
        return False, stored
    return True, json.dumps(remaining, separators=(",", ":"))
