"""Integration & unit tests cho POST /api/v1/auth/oauth/{provider} (doc 04 §4.11)."""

import hashlib
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.auth import LoginAttempt, OAuthAccount, RefreshToken, User, UserProfile
from app.models.enums import LoginFailureReason, OAuthProvider, UserStatus
from app.services import google_oauth
from app.services.google_oauth import GoogleIdentity, GoogleTokenInvalidError
from tests.conftest import persona_id

OAUTH_GOOGLE = "/api/v1/auth/oauth/google"
TEST_CLIENT_ID = "test-web-client-id.apps.googleusercontent.com"


def _oauth_body(id_token: str = "valid-google-id-token") -> dict[str, Any]:
    return {"id_token": id_token, "device": {"platform": "android", "device_name": "Pixel 8", "app_version": "0.2.0"}}


def _assert_error(res: Any, status: int, code: str) -> dict[str, Any]:
    assert res.status_code == status, res.text
    body = res.json()
    assert set(body) == {"error"}
    assert body["error"]["code"] == code
    assert isinstance(body["error"]["details"], list)
    assert body["error"]["request_id"] == res.headers["X-Request-ID"]
    return body["error"]


@pytest.fixture
def configure_google_client(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "GOOGLE_OAUTH_CLIENT_IDS", [TEST_CLIENT_ID])


def _mock_google_identity(monkeypatch: pytest.MonkeyPatch, identity: GoogleIdentity) -> None:
    async def _fake_verify(token: str) -> GoogleIdentity:
        _ = token
        return identity

    monkeypatch.setattr(google_oauth, "verify_google_id_token", _fake_verify)


async def test_google_login_existing_linked_oauth_persona(
    client: AsyncClient, db: AsyncSession, configure_google_client: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    _mock_google_identity(
        monkeypatch,
        GoogleIdentity(sub="109876543210000000015", email="trinhvy.demo@gmail.com", email_verified=True, name="Vy"),
    )
    res = await client.post(OAUTH_GOOGLE, json=_oauth_body())
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["is_new_user"] is False
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == 1800
    assert body["user"]["id"] == persona_id(15)
    assert body["user"]["roles"] == ["user"]
    assert "success" not in body and "data" not in body

    token_hash = hashlib.sha256(body["refresh_token"].encode("utf-8")).hexdigest()
    saved_token = await db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    assert saved_token is not None

    attempt = await db.scalar(
        select(LoginAttempt)
        .where(LoginAttempt.user_id == persona_id(15))
        .order_by(LoginAttempt.id.desc())
    )
    assert attempt is not None and attempt.succeeded is True and attempt.failure_reason is None


async def test_google_login_auto_links_existing_user_by_verified_email(
    client: AsyncClient, db: AsyncSession, configure_google_client: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    sub = "google-sub-link-newbie-0008"
    _mock_google_identity(
        monkeypatch,
        GoogleIdentity(sub=sub, email="newbie@smartworkout.local", email_verified=True, name="Mai"),
    )
    res = await client.post(OAUTH_GOOGLE, json=_oauth_body())
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["is_new_user"] is False
    assert body["user"]["id"] == persona_id(8)

    linked = await db.scalar(
        select(OAuthAccount).where(OAuthAccount.provider == OAuthProvider.GOOGLE, OAuthAccount.provider_subject == sub)
    )
    assert linked is not None and str(linked.user_id) == persona_id(8)


async def test_google_login_links_and_activates_pending_user(
    client: AsyncClient, db: AsyncSession, configure_google_client: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    sub = "google-sub-link-pending-0011"
    _mock_google_identity(
        monkeypatch,
        GoogleIdentity(sub=sub, email="pending@smartworkout.local", email_verified=True, name="Quang"),
    )
    res = await client.post(OAUTH_GOOGLE, json=_oauth_body())
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["is_new_user"] is False
    assert body["user"]["id"] == persona_id(11)

    user = await db.get(User, persona_id(11))
    assert user is not None
    assert user.status == UserStatus.ACTIVE
    assert user.email_verified_at is not None


async def test_google_login_creates_new_user_profile_and_role(
    client: AsyncClient, db: AsyncSession, configure_google_client: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    sub = "google-sub-brand-new-9999"
    email = "new.google.user@example.com"
    _mock_google_identity(
        monkeypatch,
        GoogleIdentity(sub=sub, email=email, email_verified=True, name="Nguyễn Google"),
    )
    res = await client.post(OAUTH_GOOGLE, json=_oauth_body())
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["is_new_user"] is True
    assert body["user"]["email"] == email
    assert body["user"]["display_name"] == "Nguyễn Google"
    assert body["user"]["roles"] == ["user"]

    user_id = body["user"]["id"]
    user = await db.get(User, user_id)
    profile = await db.get(UserProfile, user_id)
    oauth = await db.scalar(
        select(OAuthAccount).where(OAuthAccount.provider == OAuthProvider.GOOGLE, OAuthAccount.provider_subject == sub)
    )
    assert user is not None and user.password_hash is None and user.status == UserStatus.ACTIVE
    assert user.email_verified_at is not None
    assert profile is not None and profile.display_name == "Nguyễn Google"
    assert oauth is not None and str(oauth.user_id) == user_id


async def test_google_login_unverified_email_returns_403(
    client: AsyncClient, db: AsyncSession, configure_google_client: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    sub = "google-sub-unverified-0001"
    _mock_google_identity(
        monkeypatch,
        GoogleIdentity(sub=sub, email="unverified.google@example.com", email_verified=False, name="Unverified"),
    )
    _assert_error(await client.post(OAUTH_GOOGLE, json=_oauth_body()), 403, "email_not_verified")

    linked = await db.scalar(select(OAuthAccount).where(OAuthAccount.provider_subject == sub))
    assert linked is None


async def test_google_login_invalid_token_returns_401_and_logs_oauth_error(
    client: AsyncClient, db: AsyncSession, configure_google_client: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def _fail_verify(token: str) -> GoogleIdentity:
        _ = token
        raise GoogleTokenInvalidError("bad token")

    monkeypatch.setattr(google_oauth, "verify_google_id_token", _fail_verify)
    before = await db.scalar(
        select(func.count()).select_from(LoginAttempt).where(LoginAttempt.failure_reason == LoginFailureReason.OAUTH_ERROR)
    )
    _assert_error(await client.post(OAUTH_GOOGLE, json=_oauth_body("bad-token")), 401, "oauth_token_invalid")

    after = await db.scalar(
        select(func.count()).select_from(LoginAttempt).where(LoginAttempt.failure_reason == LoginFailureReason.OAUTH_ERROR)
    )
    assert (after or 0) == (before or 0) + 1


async def test_google_login_disabled_and_locked_users_rejected(
    client: AsyncClient, db: AsyncSession, configure_google_client: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    _mock_google_identity(
        monkeypatch,
        GoogleIdentity(sub="google-sub-disabled", email="disabled@smartworkout.local", email_verified=True, name="Tâm"),
    )
    _assert_error(await client.post(OAUTH_GOOGLE, json=_oauth_body()), 403, "account_disabled")
    assert await db.scalar(select(OAuthAccount).where(OAuthAccount.provider_subject == "google-sub-disabled")) is None

    _mock_google_identity(
        monkeypatch,
        GoogleIdentity(sub="google-sub-locked", email="locked@smartworkout.local", email_verified=True, name="Sơn"),
    )
    _assert_error(await client.post(OAUTH_GOOGLE, json=_oauth_body()), 423, "account_locked")
    assert await db.scalar(select(OAuthAccount).where(OAuthAccount.provider_subject == "google-sub-locked")) is None


async def test_google_login_unconfigured_client_ids_returns_503(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "GOOGLE_OAUTH_CLIENT_IDS", [])
    _assert_error(await client.post(OAUTH_GOOGLE, json=_oauth_body()), 503, "service_unavailable")


async def test_oauth_unsupported_provider_returns_422(client: AsyncClient) -> None:
    _assert_error(await client.post("/api/v1/auth/oauth/apple", json=_oauth_body()), 422, "validation_error")


async def test_verify_google_id_token_rejects_wrong_aud_and_iss(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "GOOGLE_OAUTH_CLIENT_IDS", [TEST_CLIENT_ID])

    bad_aud = {
        "aud": "other-client.apps.googleusercontent.com",
        "iss": "https://accounts.google.com",
        "sub": "123",
        "email": "a@b.com",
        "email_verified": True,
    }
    monkeypatch.setattr(google_oauth.google_id_token, "verify_oauth2_token", lambda *_a, **_kw: bad_aud)
    with pytest.raises(GoogleTokenInvalidError):
        await google_oauth.verify_google_id_token("tok")

    bad_iss = {**bad_aud, "aud": TEST_CLIENT_ID, "iss": "https://evil.example.com"}
    monkeypatch.setattr(google_oauth.google_id_token, "verify_oauth2_token", lambda *_a, **_kw: bad_iss)
    with pytest.raises(GoogleTokenInvalidError):
        await google_oauth.verify_google_id_token("tok")

    good_claims = {**bad_aud, "aud": TEST_CLIENT_ID, "iss": "accounts.google.com", "name": "  An  "}
    monkeypatch.setattr(google_oauth.google_id_token, "verify_oauth2_token", lambda *_a, **_kw: good_claims)
    identity = await google_oauth.verify_google_id_token("tok")
    assert identity == GoogleIdentity(sub="123", email="a@b.com", email_verified=True, name="An")
