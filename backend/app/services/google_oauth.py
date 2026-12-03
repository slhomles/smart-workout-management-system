"""Xác minh Google ID token (doc 04 §4.11). Chạy lời gọi chặn của google-auth trong threadpool."""

import asyncio
from dataclasses import dataclass

from google.auth.exceptions import GoogleAuthError
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from app.core.config import get_settings

GOOGLE_ISSUERS = frozenset({"accounts.google.com", "https://accounts.google.com"})


class GoogleTokenInvalidError(Exception):
    """Ném khi Google ID token sai chữ ký, hết hạn, sai `aud`/`iss` hoặc thiếu claim bắt buộc."""


@dataclass(frozen=True)
class GoogleIdentity:
    """Thông tin định danh rút từ Google ID token sau khi đã xác minh."""

    sub: str
    email: str
    email_verified: bool
    name: str | None


def _verify_sync(token: str, client_ids: list[str]) -> GoogleIdentity:
    # `audience=None` để tự đối chiếu `aud` với danh sách nhiều Client ID (Web/Android).
    try:
        claims = google_id_token.verify_oauth2_token(token, google_requests.Request(), audience=None)
    except (ValueError, GoogleAuthError) as exc:
        raise GoogleTokenInvalidError("Google ID token không hợp lệ") from exc

    if claims.get("aud") not in client_ids or claims.get("iss") not in GOOGLE_ISSUERS:
        raise GoogleTokenInvalidError("Google ID token sai aud hoặc iss")

    sub = claims.get("sub")
    email = claims.get("email")
    if not isinstance(sub, str) or not sub.strip() or not isinstance(email, str) or not email.strip():
        raise GoogleTokenInvalidError("Google ID token thiếu sub hoặc email")

    raw_name = claims.get("name")
    name = raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else None
    return GoogleIdentity(
        sub=sub.strip(),
        email=email.strip(),
        email_verified=claims.get("email_verified") is True,
        name=name,
    )


async def verify_google_id_token(token: str) -> GoogleIdentity:
    """Xác minh Google ID token trên threadpool; ném `GoogleTokenInvalidError` nếu không hợp lệ."""
    client_ids = get_settings().GOOGLE_OAUTH_CLIENT_IDS
    return await asyncio.to_thread(_verify_sync, token, client_ids)
