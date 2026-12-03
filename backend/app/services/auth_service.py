"""
Nghiệp vụ xác thực (doc 04 §3, §4, §6). Endpoint chỉ gọi các hàm ở đây.
Mỗi hàm là một transaction: commit ở cuối, kể cả khi cần ghi login_attempts trước khi báo lỗi.
"""

import math
import uuid
from datetime import datetime, timedelta
from typing import NamedTuple

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import (
    AppException,
    ConflictError,
    DataValidationError,
    NotFoundError,
    ServiceUnavailableError,
    UnauthorizedError,
)
from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.crud import auth as crud
from app.models.auth import OAuthAccount, RefreshToken, User, UserDevice, UserProfile, UserRole
from app.models.enums import LoginFailureReason, OAuthProvider, RoleCode, TokenRevokeReason, UserStatus
from app.schemas.auth import (
    AuthUserSchema,
    ChangePasswordRequest,
    DeviceInfoSchema,
    GoogleLoginRequest,
    LoginRequest,
    LoginResponse,
    MeResponse,
    OAuthLoginResponse,
    RegisterRequest,
    RegisterResponse,
    TokenPairResponse,
    UpdateMeRequest,
)
from app.schemas.base import ErrorDetail
from app.services import google_oauth, permission_service
from app.services.google_oauth import GoogleIdentity, GoogleTokenInvalidError

settings = get_settings()


def _account_locked(locked_until: datetime | None, now: datetime) -> AppException:
    details: list[ErrorDetail] = []
    headers = None
    if locked_until and locked_until > now:
        seconds = math.ceil((locked_until - now).total_seconds())
        details = [ErrorDetail(field=None, message=str(seconds), code="retry_after_seconds")]
        headers = {"Retry-After": str(seconds)}
    return AppException(423, "account_locked", "Tài khoản đang bị khoá", details, headers)


async def _db_now(db: AsyncSession) -> datetime:
    return (await db.execute(select(func.now()))).scalar_one()


async def _upsert_device(db: AsyncSession, user: User, info: DeviceInfoSchema, now: datetime) -> UserDevice:
    device = await crud.get_active_device(db, info.device_id, user.id) if info.device_id else None
    if device is None:
        device = UserDevice(user_id=user.id, platform=info.platform)
        db.add(device)
    device.platform = info.platform
    device.device_name = info.device_name
    device.os_version = info.os_version
    device.app_version = info.app_version
    device.last_seen_at = now
    if info.push_token is not None and info.push_token != device.push_token:
        device.push_token = info.push_token
        device.push_token_updated_at = now
    await db.flush()
    return device


async def _issue_refresh_token(
    db: AsyncSession,
    *,
    device_id: uuid.UUID,
    family_id: uuid.UUID,
    parent_id: uuid.UUID | None,
    now: datetime,
    ip: str | None,
    user_agent: str | None,
) -> str:
    raw, token_hash = generate_refresh_token()
    db.add(
        RefreshToken(
            device_id=device_id,
            family_id=family_id,
            parent_token_id=parent_id,
            token_hash=token_hash,
            issued_at=now,
            expires_at=now + timedelta(days=settings.JWT_REFRESH_TOKEN_EXPIRE_DAYS),
            ip_address=ip,
            user_agent=user_agent,
        )
    )
    await db.flush()
    return raw


def _email_taken() -> ConflictError:
    return ConflictError("email_already_exists", "Email đã được sử dụng")


async def _insert_user(db: AsyncSession, req: RegisterRequest) -> User:
    """Tạo dòng auth.users; INSERT vướng trùng email do request đồng thời → email_already_exists."""
    # Chỉ cài nhánh REQUIRE_EMAIL_VERIFICATION=false (doc 04 §4.2). Nhánh true (pending_verification,
    # verification_tokens, gửi email) nằm ngoài phạm vi: chờ hạ tầng email (spec auth-users Q1).
    user = User(
        email=req.email,
        password_hash=hash_password(req.password),
        status=UserStatus.ACTIVE,
        email_verified_at=await _db_now(db),
    )
    try:
        # Hai request cùng email có thể cùng qua bước kiểm tra email trong register; request sau vướng uq_users_email_alive.
        # Savepoint giữ session dùng được để vẫn trả email_already_exists thay cho 409 conflict chung.
        async with db.begin_nested():
            await crud.add_user(db, user)
    except IntegrityError:
        if await crud.get_user_by_email(db, req.email) is not None:
            raise _email_taken() from None
        raise
    return user


async def register(db: AsyncSession, req: RegisterRequest) -> RegisterResponse:
    """
    Đăng ký (doc 04 §4.2): auth.users + auth.user_profiles + auth.user_roles(user) trong một transaction.
    Email trùng tài khoản chưa xoá → 409 email_already_exists; email của tài khoản đã xoá mềm đăng ký lại được.
    """
    if await crud.get_user_by_email(db, req.email) is not None:
        raise _email_taken()
    role_id = await crud.get_role_id(db, RoleCode.USER)
    if role_id is None:
        raise RuntimeError("auth.roles thiếu role 'user' (database/postgresql/seeds/01_rbac.sql)")

    user = await _insert_user(db, req)
    profile = UserProfile(user_id=user.id, display_name=req.display_name, full_name=req.full_name)
    db.add(profile)
    db.add(UserRole(user_id=user.id, role_id=role_id, granted_by=None, expires_at=None))
    await db.flush()
    result = RegisterResponse(
        id=user.id,
        email=user.email,
        display_name=profile.display_name,
        full_name=profile.full_name,
        roles=await permission_service.get_role_codes(db, user.id),
        status=user.status,
    )
    await db.commit()
    return result


class _ClientMeta(NamedTuple):
    ip: str | None
    user_agent: str | None
    email_attempted: str


def _check_account_status(
    user: User, now: datetime, *, allow_pending: bool = False
) -> tuple[LoginFailureReason, AppException] | None:
    """Kiểm tra trạng thái tài khoản trước khi cấp phiên (dùng chung cho login mật khẩu và Google OAuth)."""
    if user.status == UserStatus.DISABLED:
        return (
            LoginFailureReason.ACCOUNT_DISABLED,
            AppException(403, "account_disabled", "Tài khoản đã bị vô hiệu hoá, vui lòng liên hệ hỗ trợ"),
        )
    if user.status == UserStatus.LOCKED or (user.locked_until and user.locked_until > now):
        return (LoginFailureReason.ACCOUNT_LOCKED, _account_locked(user.locked_until, now))
    if not allow_pending and user.status == UserStatus.PENDING_VERIFICATION:
        return (
            LoginFailureReason.EMAIL_NOT_VERIFIED,
            AppException(403, "email_not_verified", "Email chưa được xác thực"),
        )
    return None


async def _start_session(
    db: AsyncSession, user: User, device_info: DeviceInfoSchema, meta: _ClientMeta
) -> LoginResponse:
    """Ghi login thành công, upsert thiết bị, cấp refresh + access token và commit."""
    now = await _db_now(db)
    await crud.add_login_attempt(
        db, user_id=user.id, email=meta.email_attempted, ip=meta.ip, user_agent=meta.user_agent, failure_reason=None
    )
    device = await _upsert_device(db, user, device_info, now)
    refresh_raw = await _issue_refresh_token(
        db, device_id=device.id, family_id=uuid.uuid4(), parent_id=None, now=now, ip=meta.ip, user_agent=meta.user_agent
    )
    roles = await permission_service.get_role_codes(db, user.id)
    profile = await crud.get_profile(db, user.id)
    await db.commit()

    return LoginResponse(
        access_token=create_access_token(user_id=user.id, roles=roles, device_id=device.id),
        refresh_token=refresh_raw,
        expires_in=settings.JWT_ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        device_id=device.id,
        user=AuthUserSchema(
            id=user.id, email=user.email, display_name=profile.display_name if profile else None, roles=roles
        ),
    )


async def _record_failure(
    db: AsyncSession, user_id: uuid.UUID | None, meta: _ClientMeta, reason: LoginFailureReason
) -> None:
    await crud.add_login_attempt(
        db, user_id=user_id, email=meta.email_attempted, ip=meta.ip, user_agent=meta.user_agent, failure_reason=reason
    )
    await db.commit()


async def login(db: AsyncSession, req: LoginRequest, ip: str | None, user_agent: str | None) -> LoginResponse:
    now = await _db_now(db)
    user = await crud.get_user_by_email(db, req.email)
    meta = _ClientMeta(ip=ip, user_agent=user_agent, email_attempted=req.email)

    # Khoá tạm vì brute-force: kiểm tra trước để không tốn CPU bcrypt (doc 04 §4.3, §6.2).
    if user and user.locked_until and user.locked_until > now:
        await _record_failure(db, user.id, meta, LoginFailureReason.ACCOUNT_LOCKED)
        raise _account_locked(user.locked_until, now)

    # Sai email/mật khẩu/không có mật khẩu → cùng một thông báo.
    # verify_password luôn chạy (kể cả khi không có user) để thời gian phản hồi không lộ email nào tồn tại.
    password_ok = verify_password(req.password, user.password_hash if user else None)
    if user is None:
        await _record_failure(db, None, meta, LoginFailureReason.INVALID_CREDENTIALS)
        raise UnauthorizedError("invalid_credentials", "Email hoặc mật khẩu không đúng")
    if not password_ok:
        await crud.add_login_attempt(
            db, user_id=user.id, email=req.email, ip=ip, user_agent=user_agent,
            failure_reason=LoginFailureReason.INVALID_CREDENTIALS,
        )
        since = now - timedelta(minutes=settings.LOGIN_FAILURE_WINDOW_MINUTES)
        if await crud.count_recent_failures(db, user.id, since) >= settings.LOGIN_MAX_FAILED_ATTEMPTS:
            user.locked_until = now + timedelta(minutes=settings.LOGIN_LOCK_MINUTES)
        await db.commit()
        raise UnauthorizedError("invalid_credentials", "Email hoặc mật khẩu không đúng")

    # Chỉ báo lỗi trạng thái cụ thể sau khi mật khẩu đúng.
    status_error = _check_account_status(user, now)
    if status_error is not None:
        reason, exc = status_error
        await _record_failure(db, user.id, meta, reason)
        raise exc

    return await _start_session(db, user, req.device, meta)


def _display_name_from_google(identity: GoogleIdentity) -> str:
    raw = (identity.name or identity.email.split("@", 1)[0]).strip()
    return (raw or "User")[:50]


async def _create_google_user(db: AsyncSession, identity: GoogleIdentity, now: datetime) -> User:
    role_id = await crud.get_role_id(db, RoleCode.USER)
    if role_id is None:
        raise RuntimeError("auth.roles thiếu role 'user' (database/postgresql/seeds/01_rbac.sql)")
    user = await crud.add_user(
        db, User(email=identity.email, password_hash=None, status=UserStatus.ACTIVE, email_verified_at=now)
    )
    full_name = identity.name[:100] if identity.name else None
    db.add(UserProfile(user_id=user.id, display_name=_display_name_from_google(identity), full_name=full_name))
    db.add(UserRole(user_id=user.id, role_id=role_id, granted_by=None, expires_at=None))
    await crud.add_oauth_account(
        db,
        OAuthAccount(
            user_id=user.id,
            provider=OAuthProvider.GOOGLE,
            provider_subject=identity.sub,
            provider_email=identity.email,
            linked_at=now,
        ),
    )
    return user


async def _resolve_google_user(
    db: AsyncSession, identity: GoogleIdentity, meta: _ClientMeta, now: datetime
) -> tuple[User, bool]:
    linked = await crud.get_oauth_account(db, OAuthProvider.GOOGLE, identity.sub)
    if linked is not None:
        user = await crud.get_user(db, linked.user_id)
        if user is None:
            await _record_failure(db, None, meta, LoginFailureReason.OAUTH_ERROR)
            raise UnauthorizedError("oauth_token_invalid", "Tài khoản liên kết không còn khả dụng")
        status_error = _check_account_status(user, now)
        if status_error is not None:
            await _record_failure(db, user.id, meta, status_error[0])
            raise status_error[1]
        return user, False

    existing = await crud.get_user_by_email(db, identity.email)
    if not identity.email_verified:
        await _record_failure(db, existing.id if existing else None, meta, LoginFailureReason.EMAIL_NOT_VERIFIED)
        raise AppException(403, "email_not_verified", "Email Google chưa được xác thực")
    if existing is None:
        return await _create_google_user(db, identity, now), True

    status_error = _check_account_status(existing, now, allow_pending=True)
    if status_error is not None:
        await _record_failure(db, existing.id, meta, status_error[0])
        raise status_error[1]
    await crud.add_oauth_account(
        db,
        OAuthAccount(
            user_id=existing.id,
            provider=OAuthProvider.GOOGLE,
            provider_subject=identity.sub,
            provider_email=identity.email,
            linked_at=now,
        ),
    )
    if existing.email_verified_at is None:
        existing.email_verified_at = now
    if existing.status == UserStatus.PENDING_VERIFICATION:
        existing.status = UserStatus.ACTIVE
    await db.flush()
    return existing, False


async def login_with_google(
    db: AsyncSession, req: GoogleLoginRequest, ip: str | None, user_agent: str | None
) -> OAuthLoginResponse:
    """Đăng nhập bằng Google ID token (doc 04 §4.11): xác minh, tự liên kết hoặc tạo tài khoản, cấp phiên."""
    if not get_settings().GOOGLE_OAUTH_CLIENT_IDS:
        raise ServiceUnavailableError("Đăng nhập Google chưa được cấu hình")

    try:
        identity = await google_oauth.verify_google_id_token(req.id_token)
    except GoogleTokenInvalidError:
        invalid_meta = _ClientMeta(ip=ip, user_agent=user_agent, email_attempted="google_oauth")
        await _record_failure(db, None, invalid_meta, LoginFailureReason.OAUTH_ERROR)
        raise UnauthorizedError("oauth_token_invalid", "Token Google không hợp lệ hoặc đã hết hạn") from None

    now = await _db_now(db)
    meta = _ClientMeta(ip=ip, user_agent=user_agent, email_attempted=identity.email)
    user, is_new_user = await _resolve_google_user(db, identity, meta, now)
    session = await _start_session(db, user, req.device, meta)
    return OAuthLoginResponse(**session.model_dump(), is_new_user=is_new_user)


async def refresh(db: AsyncSession, raw_token: str, ip: str | None, user_agent: str | None) -> TokenPairResponse:
    now = await _db_now(db)
    token = await crud.get_refresh_token_for_update(db, hash_token(raw_token))
    if token is None:
        raise UnauthorizedError("token_invalid", "Refresh token không hợp lệ")

    if token.revoked_at is not None:
        if token.revoke_reason == TokenRevokeReason.ROTATED:
            # Token đã xoay vòng bị gửi lại → nghi bị đánh cắp: thu hồi cả family.
            await crud.revoke_family(db, token.family_id, TokenRevokeReason.REUSE_DETECTED)
            await db.commit()
            raise UnauthorizedError("token_reused", "Phiên đăng nhập không còn an toàn, vui lòng đăng nhập lại")
        raise UnauthorizedError("token_invalid", "Refresh token đã bị thu hồi")

    if token.expires_at <= now:
        raise UnauthorizedError("token_expired", "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại")

    device = await db.get(UserDevice, token.device_id)
    user = await crud.get_user(db, device.user_id) if device else None
    if device is None or device.revoked_at is not None or user is None or user.status != UserStatus.ACTIVE:
        token.revoked_at = now
        token.revoke_reason = (
            TokenRevokeReason.DEVICE_REVOKED if device is None or device.revoked_at else TokenRevokeReason.ADMIN_REVOKED
        )
        await db.commit()
        raise UnauthorizedError("token_invalid", "Phiên đăng nhập không còn hiệu lực")

    token.revoked_at = now
    token.revoke_reason = TokenRevokeReason.ROTATED
    await db.flush()
    new_raw = await _issue_refresh_token(
        db, device_id=device.id, family_id=token.family_id, parent_id=token.id, now=now, ip=ip, user_agent=user_agent
    )
    device.last_seen_at = now
    roles = await permission_service.get_role_codes(db, user.id)
    await db.commit()

    return TokenPairResponse(
        access_token=create_access_token(user_id=user.id, roles=roles, device_id=device.id),
        refresh_token=new_raw,
        expires_in=settings.JWT_ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        device_id=device.id,
    )


async def logout(db: AsyncSession, user_id: uuid.UUID, raw_token: str) -> bool:
    """Idempotent: token không tồn tại / đã thu hồi vẫn thành công (doc 04 §4.5)."""
    token = await crud.get_user_refresh_token(db, hash_token(raw_token), user_id)
    if token is None or token.revoked_at is not None:
        return False
    token.revoked_at = await _db_now(db)
    token.revoke_reason = TokenRevokeReason.LOGOUT
    await db.commit()
    return True


async def logout_all(db: AsyncSession, user_id: uuid.UUID) -> int:
    """Thu hồi mọi refresh token chưa thu hồi trên mọi thiết bị của user (`logout`, doc 04 §4.5); trả số token."""
    revoked = await crud.revoke_user_tokens(db, user_id, TokenRevokeReason.LOGOUT)
    await db.commit()
    return revoked


async def change_password(db: AsyncSession, user: User, req: ChangePasswordRequest) -> MeResponse:
    """
    Đổi mật khẩu (doc 04 §4.7). Sai mật khẩu hiện tại, kể cả tài khoản chỉ OAuth → 401 invalid_credentials.
    Thành công: băm mật khẩu mới, `password_changed_at = now()` (giờ DB), thu hồi mọi refresh token
    (`password_changed`), xoá cache permission. Client phải đăng nhập lại.
    """
    if not verify_password(req.current_password, user.password_hash):
        raise UnauthorizedError("invalid_credentials", "Mật khẩu hiện tại không đúng")

    user_id = user.id
    user.password_hash = hash_password(req.new_password)
    user.password_changed_at = await _db_now(db)
    await crud.revoke_user_tokens(db, user_id, TokenRevokeReason.PASSWORD_CHANGED)
    result = await get_me(db, user)
    await db.commit()
    await permission_service.invalidate_permissions(user_id)
    return result


async def get_me(db: AsyncSession, user: User) -> MeResponse:
    profile = await crud.get_profile(db, user.id)
    roles = await permission_service.get_role_codes(db, user.id)
    perms = await permission_service.get_permissions(db, user.id)
    return MeResponse(
        id=user.id,
        email=user.email,
        status=user.status,
        email_verified_at=user.email_verified_at,
        display_name=profile.display_name if profile else None,
        full_name=profile.full_name if profile else None,
        avatar_media_id=profile.avatar_media_id if profile else None,
        locale=profile.locale if profile else None,
        timezone=profile.timezone if profile else None,
        unit_system=profile.unit_system if profile else None,
        roles=roles,
        permissions=sorted(perms),
    )


async def update_me(db: AsyncSession, user: User, req: UpdateMeRequest) -> MeResponse:
    """
    Sửa một phần hồ sơ hiển thị của user hiện tại (`PATCH /auth/me`, spec auth-users quyết định 5).
    Chỉ ghi field có trong request; `timezone` phải có trong `pg_catalog.pg_timezone_names`, kiểm tra trước khi ghi.
    `updated_at` do trigger DB gán. Trả hồ sơ sau cập nhật, cùng dạng `GET /auth/me`.
    """
    changes = req.model_dump(exclude_unset=True)
    profile = await crud.get_profile(db, user.id)
    if profile is None:
        raise NotFoundError("user_not_found", "Người dùng không tồn tại")
    if "timezone" in changes and not await crud.timezone_exists(db, changes["timezone"]):
        raise DataValidationError([ErrorDetail(field="timezone", message="Múi giờ không hợp lệ", code="value_error")])

    for field, value in changes.items():
        setattr(profile, field, value)
    await db.flush()
    # get_me đọc lại profile cùng session (identity map) nên thấy giá trị vừa ghi.
    result = await get_me(db, user)
    await db.commit()
    return result
