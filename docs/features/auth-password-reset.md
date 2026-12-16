---
module: auth-password-reset
branch: feat/add-password-reset-api
commit_scope: auth
owner: member3
target: backend
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: yes
allow_new_dependencies: no
---

# Module: Quên mật khẩu – gửi mã 6 chữ số qua email và đặt lại mật khẩu (backend)

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Người dùng quên mật khẩu tự lấy lại được tài khoản mà không cần quản trị viên:
1. nhập email ở app, nhận email chứa **mã 6 chữ số** (hạn 30 phút);
2. nhập mã và mật khẩu mới để đặt lại mật khẩu, rồi đăng nhập bằng mật khẩu mới.

Module không thuộc chức năng đánh số nào của đề tài (`feature = null`), thuộc nhóm Auth & Users (doc 05 §6.3, tiền tố `/auth`). Module trả lời hai câu hỏi đang treo của spec `auth-users` (nhóm chốt 16/12/2026):
- Q1 (hạ tầng email): gửi qua **SMTP Gmail** bằng `smtplib` của thư viện chuẩn Python, không thêm thư viện.
- Q2 (mã lỗi token sai): đăng ký mã mới **`verification_token_invalid` (400)** ở `Claude_api_respone.md` §10.1, không dùng `token_invalid` (401).

Thiết kế chi tiết đã được ghi vào `docs/architecture/04-auth-strategy.md` §4.8, §5, §6.3, §6.4 trước khi chạy module. Spec này cụ thể hoá thành file, hàm và test case.

Hiện trạng code (đã merge: `auth-users` PR #17, Google OAuth):
- `backend/app/api/v1/endpoints/auth.py`: có `register`, `login`, `oauth/{provider}`, `refresh`, `logout`, `logout-all`, `me`, `change-password`; hàm `_client(request)` lấy IP và user agent.
- `backend/app/services/auth_service.py` (479 dòng): `change_password` là mẫu cho phần cập nhật mật khẩu (băm, `password_changed_at` theo giờ DB, `crud.revoke_user_tokens(..., TokenRevokeReason.PASSWORD_CHANGED)`, `permission_service.invalidate_permissions`). File đã dài nên **không** thêm logic mới vào file này.
- `backend/app/crud/auth.py` (307 dòng): có `get_user_by_email` (citext, `deleted_at IS NULL`) và `revoke_user_tokens` (trả số token bị thu hồi). Không thêm hàm mới vào file này.
- `backend/app/schemas/auth.py`: có `EmailAddress`, `NewPassword` (chính sách doc 04 §6.1), `RevokedTokensResponse { revoked_count }`; các request dùng `extra="forbid"`.
- `backend/app/core/exceptions.py`: `AppException(status_code, code, message, details, headers)`, `BadRequestError(code, message)` (400), `ServiceUnavailableError(message, details)` (503). Không cần lớp lỗi mới.
- `backend/app/core/redis_client.py`: `get_redis()`; nơi gọi phải chịu được lỗi Redis (xem `permission_service`).
- `backend/app/core/security.py`: `hash_password`, `verify_password`, `hash_token` (SHA-256).
- **Chưa có**: model `VerificationToken`, enum `TokenPurpose`, hạ tầng gửi email, hàm giới hạn tần suất dùng Redis.
- DB đã có sẵn bảng `auth.verification_tokens` và enum `auth.token_purpose` (`database/postgresql/schemas/02_auth.sql`). **Không** cần migration.

## 2. Phạm vi

| Method | Path | Mô tả | Quyền (permission) |
|---|---|---|---|
| POST | `/api/v1/auth/forgot-password` | Gửi mã 6 chữ số đặt lại mật khẩu qua email | công khai |
| POST | `/api/v1/auth/reset-password` | Đặt mật khẩu mới bằng email + mã | công khai |

- Tiền tố `/auth` theo doc 05 §6.3 (Auth & Users). KHÔNG tạo tiền tố mới.
- Bảng DB dùng: `auth.users`, `auth.verification_tokens`, `auth.refresh_tokens`, `auth.user_devices`.

### 2.1. Request và response

`POST /auth/forgot-password`:
- Request `ForgotPasswordRequest`: `{ "email": EmailAddress }`, `extra="forbid"`.
- Response `200` `ForgotPasswordResponse`: `{ "message": str, "expires_in": int }`.
  - `message` cố định: `"Nếu email đã được đăng ký, mã đặt lại mật khẩu đã được gửi tới hộp thư. Mã có hiệu lực trong 30 phút."` (số phút lấy từ `PASSWORD_RESET_CODE_TTL_MINUTES`).
  - `expires_in` = `PASSWORD_RESET_CODE_TTL_MINUTES * 60` (mặc định `1800`).
  - Body **giống hệt nhau** cho mọi email (có hay không có tài khoản).

`POST /auth/reset-password`:
- Request `ResetPasswordRequest`: `{ "email": EmailAddress, "code": str, "new_password": NewPassword }`, `extra="forbid"`. `code` khớp `^[0-9]{6}$`; sai → `422 validation_error`, `field="code"`.
- Response `200`: dùng lại `RevokedTokensResponse` `{ "revoked_count": int }` (số refresh token vừa bị thu hồi).

Lỗi (`Claude_api_respone.md` §3, §10, §10.1):

| Tình huống | Status | `error.code` | `message` |
|---|---|---|---|
| Sai định dạng body (email, code, mật khẩu yếu, field lạ) | 422 | `validation_error` | mặc định của handler |
| Chưa cấu hình SMTP (`SMTP_HOST` rỗng), chỉ ở `forgot-password` | 503 | `service_unavailable` | "Chức năng gửi email chưa được cấu hình" |
| Vượt `rl:forgot:ip:{ip}` | 429 | `rate_limit_exceeded` | "Bạn gửi quá nhiều yêu cầu, vui lòng thử lại sau {n} giây"; header `Retry-After: {n}` |
| Mã sai, hết hạn, đã dùng, bị vô hiệu; email không có tài khoản hợp lệ | 400 | `verification_token_invalid` | "Mã không đúng hoặc đã hết hạn" (một thông điệp cho mọi trường hợp) |
| Redis lỗi khi đếm lần nhập sai ở `reset-password` | 503 | `service_unavailable` | "Dịch vụ tạm thời không khả dụng" |

429 dùng `AppException(429, "rate_limit_exceeded", message, headers={"Retry-After": str(n)})`; 400 dùng `BadRequestError("verification_token_invalid", ...)`; 503 dùng `ServiceUnavailableError`.

### 2.2. Luồng `forgot-password` (doc 04 §4.8)

1. Pydantic kiểm tra body (422).
2. `SMTP_HOST` rỗng → 503 (trước khi tra email).
3. Giới hạn theo IP: `rate_limit_service.hit("rl:forgot:ip:{ip}", 10, 3600)`. Vượt → 429 kèm `Retry-After` = số giây còn lại của khoá (TTL, tối thiểu 1). `ip` lấy bằng `_client(request)`; `ip` là `None` thì bỏ qua bước này.
4. Giới hạn theo email: `hit("rl:forgot:email:{email.lower()}", 3, 3600)`. Vượt → trả `200` như bình thường, không tạo mã, không gửi.
5. Redis lỗi ở bước 3 hoặc 4 (`RedisError`, `OSError`): bỏ qua giới hạn, ghi log cảnh báo (không ghi email), xử lý tiếp. Lý do: Redis không phải nguồn dữ liệu chính (`redis_client.py`), và gửi email không làm thay đổi tài khoản.
6. `crud.get_user_by_email`. Chỉ tiếp tục khi có user, `deleted_at IS NULL`, `status = 'active'` (kể cả `locked_until > now()` do brute-force). Ngược lại trả `200`, không làm gì.
7. Trong một transaction:
   - vô hiệu mọi mã `password_reset` chưa dùng của user (`consumed_at = now()`);
   - sinh `token_id = uuid4()`, `code = security.generate_reset_code()`;
   - ghi `verification_tokens(id=token_id, user_id, purpose='password_reset', token_hash=security.hash_reset_code(token_id, code), expires_at = now() + PASSWORD_RESET_CODE_TTL_MINUTES)` (giờ DB, như `change_password` dùng `_db_now`);
   - commit.
8. Đăng ký `BackgroundTasks.add_task(password_reset_service.send_reset_email, email, code)`, trả `200`. Hàm gửi gọi `email_service.send_email(...)`; mọi lỗi (`smtplib.SMTPException`, `OSError`) chỉ ghi log mức `error` kèm `user_id`/loại lỗi, **không** ghi mã và không ghi nội dung email.

### 2.3. Luồng `reset-password` (doc 04 §4.8)

1. Pydantic kiểm tra body (422).
2. `crud.get_user_by_email`; không có user hợp lệ như bước 6 ở trên → 400 `verification_token_invalid`.
3. Lấy mã `password_reset` mới nhất của user có `consumed_at IS NULL` và `expires_at > now()` (khoá hàng `FOR UPDATE`). Không có → 400.
4. `hmac.compare_digest(token.token_hash, security.hash_reset_code(token.id, code))`:
   - Sai: `rate_limit_service.increment("rl:reset:attempts:{token.id}", ttl = số giây còn lại tới expires_at, tối thiểu 1)`. Nếu số lần sai ≥ `PASSWORD_RESET_MAX_ATTEMPTS` (5) thì đặt `consumed_at = now()` và commit. Trả 400. Redis lỗi → 503 (không ghi gì vào DB).
   - Đúng: tiếp bước 5.
5. Trong một transaction:
   - `password_hash = hash_password(new_password)`, `password_changed_at = now()` (giờ DB), `locked_until = NULL`;
   - `consumed_at = now()` cho mã vừa dùng;
   - `revoked_count = crud.revoke_user_tokens(db, user.id, TokenRevokeReason.PASSWORD_CHANGED)`;
   - commit, rồi `permission_service.invalidate_permissions(user.id)`;
   - xoá khoá `rl:reset:attempts:{token.id}` (lỗi Redis ở đây chỉ ghi log).
6. Trả `{ "revoked_count": revoked_count }`.

Không ghi `auth.login_attempts` cho hai endpoint này (bảng đó chỉ dành cho đăng nhập, doc 04 §4.3).

### 2.4. Email

- Tiêu đề: `Mã đặt lại mật khẩu Smart Workout`.
- Nội dung văn bản thuần, UTF-8:

```
Xin chào,

Mã đặt lại mật khẩu Smart Workout của bạn là: {code}

Mã có hiệu lực trong {ttl} phút. Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này; mật khẩu hiện tại vẫn giữ nguyên.
```

- Người gửi: `SMTP_FROM`, rỗng thì `SMTP_USERNAME`. Người nhận: email của tài khoản trong DB (không phải chuỗi người dùng gõ).

### 2.5. File được thêm, sửa

| File | Việc |
|---|---|
| `backend/app/core/config.py` (core) | Thêm vào `Settings`: `SMTP_HOST: str = ""`, `SMTP_PORT: int = 587`, `SMTP_USERNAME: str = ""`, `SMTP_PASSWORD: str = ""`, `SMTP_FROM: str = ""`, `SMTP_USE_TLS: bool = True`, `SMTP_TIMEOUT_SECONDS: float = 10.0`, `PASSWORD_RESET_CODE_TTL_MINUTES: int = 30`, `PASSWORD_RESET_MAX_ATTEMPTS: int = 5` (doc 04 §6.4). KHÔNG đổi hành vi khác của file |
| `backend/app/core/security.py` (core) | Thêm `generate_reset_code() -> str` (`f"{secrets.randbelow(10**6):06d}"`) và `hash_reset_code(token_id: uuid.UUID, code: str) -> str` (HMAC-SHA256 với khoá `JWT_SECRET_KEY`, thông điệp `f"{token_id}:{code}"`, trả hex 64 ký tự). Không sửa hàm có sẵn |
| `backend/app/models/enums.py` | Thêm `TokenPurpose(StrEnum)`: `email_verification`, `phone_verification`, `password_reset` (đúng `auth.token_purpose`) |
| `backend/app/models/auth.py` | Thêm model `VerificationToken` khớp `auth.verification_tokens` (cột, kiểu, `schema="auth"`, enum `auth.token_purpose` với `create_type=False` như các enum khác của file) |
| `backend/app/schemas/auth.py` | Thêm `ForgotPasswordRequest`, `ForgotPasswordResponse`, `ResetPasswordRequest` (có `json_schema_extra` ví dụ) |
| `backend/app/crud/password_reset.py` (mới) | `invalidate_unused_reset_tokens`, `create_reset_token`, `get_active_reset_token_for_update`, `consume_token`. Chỉ truy vấn, không commit |
| `backend/app/services/password_reset_service.py` (mới) | `request_password_reset`, `reset_password`, `send_reset_email`; ranh giới transaction ở đây |
| `backend/app/services/email_service.py` (mới) | `async def send_email(to: str, subject: str, body: str) -> None`: dựng `email.message.EmailMessage`, chạy `smtplib.SMTP(host, port, timeout=...)` trong `asyncio.to_thread`, `starttls()` khi `SMTP_USE_TLS`, `login` khi có `SMTP_USERNAME`, `send_message` |
| `backend/app/services/rate_limit_service.py` (mới) | `async def hit(key, limit, window_seconds) -> RateLimitResult` (`allowed: bool`, `retry_after: int`): `INCR`, đặt `EXPIRE` ở lần đầu, `retry_after` = TTL còn lại; `async def increment(key, ttl_seconds) -> int`; `async def clear(key) -> None`. Gọi `get_redis()` qua tên trong module này (để test thay được); để lỗi Redis nổi lên cho nơi gọi quyết định |
| `backend/app/api/v1/endpoints/auth.py` | Thêm 2 route, endpoint mỏng: gọi service, truyền `BackgroundTasks` và IP. Swagger: `summary`, `description` bắt đầu bằng "Quyền: **công khai**.", `responses` liệt kê 400/422/429/503 tương ứng |
| `backend/.env.example` | Thêm 9 biến ở doc 04 §6.4 với giá trị mặc định; `SMTP_PASSWORD=` để trống, kèm chú thích "App Password của Gmail, KHÔNG commit giá trị thật" |
| `backend/tests/...` | Test mới (mục 5), gợi ý `tests/integration/test_auth_password_reset_api.py`, `tests/unit/test_password_reset_security.py`, `tests/unit/test_email_service.py`, `tests/unit/test_rate_limit_service.py` |

Tên hàm trong bảng trên là tên chốt để test gọi thống nhất.

## 3. Ngoài phạm vi

- `POST /auth/verify-email` và nhánh `REQUIRE_EMAIL_VERIFICATION=true` của register (dùng chung `email_service` và mã lỗi mới, làm ở module khác).
- Giới hạn tần suất của đăng nhập và đăng ký (`rl:login:ip`, `rl:register:ip`, doc 04 §6.3): `rate_limit_service` dùng lại được sau này nhưng module này không áp dụng cho route khác.
- Màn hình app di động: module `fe-password-reset`. Website quản trị không có quên mật khẩu.
- Email HTML, đa ngôn ngữ, mẫu email trong DB; hàng đợi gửi email; job dọn `verification_tokens` cũ.
- Sửa seed `seed-reset-trainer-*` (dạng cũ, doc 04 §9) và mọi thay đổi ở `database/`.
- Thêm thư viện (`requirements.txt`): dùng `smtplib`, `hmac`, `secrets` của thư viện chuẩn.
- Cấu hình SMTP thật trên staging: owner tự thêm biến vào `.env` của máy staging sau khi module merge (mục 6, quyết định 9).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/architecture/04-auth-strategy.md` §1, §4.7, **§4.8**, §5, §6.1, §6.3, §6.4, §6.5, §8.1, §9, §10.
- `docs/architecture/Claude_api_respone.md` §1, §3, §4, §6 (`Retry-After`), §8, §9, §10, §10.1.
- `docs/architecture/05-tooling-workflow.md` §6.1, §6.2, §7.3, §10.
- `docs/guides/coding-standards.md` (toàn bộ; file mới ≤ 300 dòng, hàm ≤ 40 dòng).
- `docs/database/data-dictionary.md` phần `auth.verification_tokens`, `auth.users`; `database/postgresql/schemas/02_auth.sql` (bảng, enum, ràng buộc `ck_verification_tokens_*`, `uq_verification_tokens_token_hash`).
- `docs/database/test-dataset.md` §2 (persona 03 `demo`, 11 `pending`, 12 `locked`, 13 `disabled`, 14 `deleted`, 15 `oauth`).
- `docs/features/auth-users.md` §6 (quyết định 1–4, Q1, Q2) để hiểu quy ước của module auth trước đó.
- Code: `backend/app/api/v1/endpoints/auth.py`, `services/auth_service.py` (`change_password`, `_db_now`), `crud/auth.py`, `schemas/auth.py`, `core/security.py`, `core/config.py`, `core/exceptions.py`, `core/redis_client.py`, `services/permission_service.py`, `tests/conftest.py`, `tests/integration/test_auth_api.py` (mẫu test đổi mật khẩu).

## 5. Test cases

Quy ước chung cho mọi test:
- Không gửi email thật, không dùng Redis dùng chung của nhóm: test thay `email_service.send_email` bằng hàm ghi lại các lần gọi (`monkeypatch.setattr`), và thay `rate_limit_service.get_redis` bằng một Redis giả trong bộ nhớ (hỗ trợ `incr`, `expire`, `ttl`, `delete`; có chế độ ném `redis.exceptions.RedisError`). Redis giả đặt trong file test hoặc `tests/fakes_redis.py` (không sửa `tests/conftest.py`).
- SMTP được bật bằng `monkeypatch.setattr(get_settings(), "SMTP_HOST", "smtp.test")` trừ ca kiểm tra chưa cấu hình.
- Lấy mã từ nội dung email bắt được bằng regex `\b\d{6}\b`.
- Chạy trên PostgreSQL thật với transaction rollback (doc 05 §10); muốn mã hết hạn thì `UPDATE auth.verification_tokens SET created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour'` (giữ `ck_verification_tokens_expiry`).
- "Body giống hệt" nghĩa là `response.json()` bằng nhau.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| PWR-01 | `security.generate_reset_code`, `hash_reset_code` | Gọi `generate_reset_code()` 1.000 lần; `monkeypatch` `secrets.randbelow` trả `42`; `hash_reset_code(id_a, "123456")` hai lần, với `id_b`, với mã `"123457"`, và sau khi đổi `JWT_SECRET_KEY` | Mọi mã khớp `^[0-9]{6}$`; ca `42` trả `"000042"`. Băm cùng đầu vào cho cùng kết quả, là hex 64 ký tự khớp `ck_verification_tokens_hash_format`; đổi `id`, đổi mã hoặc đổi khoá đều cho kết quả khác; kết quả khác `hashlib.sha256("123456")` và bằng `hmac.new(key, f"{id_a}:123456", sha256).hexdigest()` |
| PWR-02 | `POST /auth/forgot-password` | `{ "email": "demo@smartworkout.local" }` | `200`, body đúng 2 key `message`, `expires_in`; `expires_in == 1800`. `send_email` được gọi đúng 1 lần với `to = "demo@smartworkout.local"`, tiêu đề "Mã đặt lại mật khẩu Smart Workout", nội dung có 6 chữ số và "30 phút". DB có đúng 1 dòng mới `verification_tokens` của user `…03`, `purpose = 'password_reset'`, `consumed_at IS NULL`, `expires_at - created_at` = 30 phút (sai số ≤ 5 giây), `token_hash == hash_reset_code(id, mã)`. Mã không có trong body phản hồi và không có trong log (`caplog`) |
| PWR-03 | `POST /auth/forgot-password` | Lần lượt: email không tồn tại `"khong-co@example.com"`; `deleted@`, `locked@`, `disabled@`, `pending@` (`@smartworkout.local`) | Mọi ca: `200` và body giống hệt PWR-02. `send_email` không được gọi. Không có dòng `verification_tokens` mới cho bất kỳ user nào |
| PWR-04 | `POST /auth/forgot-password` | (a) email `"DEMO@SmartWorkout.Local"`; (b) `"khong-phai-email"`; (c) body `{}`; (d) có thêm field `"token": "x"` | (a) `200`, `send_email` gọi với `to = "demo@smartworkout.local"` (email trong DB). (b), (c), (d): `422` `validation_error`, `details[].field` lần lượt là `email`, `email`, `token`; `send_email` không được gọi |
| PWR-05 | `POST /auth/forgot-password` | `SMTP_HOST = ""`; gọi với demo và với email không tồn tại | Cả hai: `503`, `error.code = "service_unavailable"`. Không có dòng `verification_tokens` mới; `send_email` không được gọi |
| PWR-06 | Giới hạn tần suất `forgot-password` | (a) 11 request liên tiếp cùng IP với 11 email khác nhau không tồn tại; (b) 4 request liên tiếp cho demo (4 < 10 nên không chạm giới hạn IP); (c) Redis giả ở chế độ lỗi, gọi với demo | (a) 10 request đầu `200`; request 11: `429`, `error.code = "rate_limit_exceeded"`, header `Retry-After` là số nguyên trong `[1, 3600]`. (b) Cả 4 đều `200` với body giống hệt; `send_email` chỉ được gọi 3 lần; chỉ 3 dòng `verification_tokens` mới. (c) `200`, `send_email` gọi 1 lần (bỏ qua giới hạn khi Redis lỗi) |
| PWR-07 | Mã mới vô hiệu mã cũ | Gọi forgot cho demo 2 lần, bắt mã `c1`, `c2` (khác nhau; nếu trùng thì lặp lại để được 2 mã khác); reset bằng `c1`; reset bằng `c2` | Sau lần forgot thứ hai, dòng của `c1` có `consumed_at` khác null. Reset bằng `c1`: `400` `verification_token_invalid`. Reset bằng `c2`: `200` |
| PWR-08 | `POST /auth/reset-password` thành công | Đăng nhập demo bằng `Demo@123` lấy access token `A` (giữ lại), đếm `n` = số refresh token chưa thu hồi của demo. Forgot → mã `c`. Reset `{ email: demo, code: c, new_password: "Moi@12345" }` | `200`, body đúng `{ "revoked_count": n }`, `n ≥ 1`. Dòng mã có `consumed_at` khác null. `users.password_changed_at` mới hơn trước. Mọi refresh token của demo có `revoked_at` khác null, các token vừa thu hồi có `revoke_reason = 'password_changed'`. `GET /auth/me` với `A` → `401` `token_invalid`. Đăng nhập bằng `"Moi@12345"` → `200`; bằng `"Demo@123"` → `401` `invalid_credentials` |
| PWR-09 | Reset cho tài khoản chỉ OAuth và tài khoản khoá tạm | (a) `oauth@` (`password_hash` NULL): forgot → mã → reset với `"Moi@12345"`. (b) Đặt `locked_until = now() + interval '15 minutes'` cho demo (status vẫn `active`): forgot → mã → reset | (a) forgot gửi email (status `active`); reset `200`; sau đó đăng nhập `oauth@` bằng `"Moi@12345"` → `200`. (b) forgot gửi email; reset `200`; `users.locked_until` là NULL; đăng nhập bằng mật khẩu mới → `200` |
| PWR-10 | `POST /auth/reset-password` mã không hợp lệ | Demo đã có mã hợp lệ `c`. Lần lượt: (a) mã sai `c` cộng 1 (mod 10^6, đủ 6 số); (b) mã `c` nhưng email `power@smartworkout.local` (không có mã); (c) email không tồn tại; (d) `newbie@` nhận mã `c3`, sau đó `UPDATE auth.users SET status = 'disabled'` cho newbie, reset bằng `c3`; (e) mã `c` sau khi đã hết hạn (UPDATE như quy ước); (f) mã `c` sau khi đã reset thành công một lần | Mọi ca: `400`, `error.code = "verification_token_invalid"`, cùng `message` "Mã không đúng hoặc đã hết hạn". Ở các ca (a)–(e): `password_hash` của user liên quan không đổi và không refresh token nào bị thu hồi |
| PWR-11 | Giới hạn lần nhập sai | Demo có mã `c`. (a) Gửi 4 mã sai: mỗi lần `400`, dòng mã vẫn `consumed_at IS NULL`; lần sai thứ 5: `400` và `consumed_at` khác null; sau đó gửi `c` → `400`. (b) Mã mới `c2`, Redis giả ở chế độ lỗi, gửi mã sai | (a) đúng như mô tả; mật khẩu demo không đổi. (b) `503`, `error.code = "service_unavailable"`; `consumed_at` của `c2` vẫn NULL; mật khẩu không đổi |
| PWR-12 | `POST /auth/reset-password` sai định dạng | Lần lượt: `new_password` = `"abcdefgh"`, `"12345678"`, `"Ab1"`, `"Aa1" + "é"*35`; `code` = `"12345"`, `"1234567"`, `"12a456"`, `""`; thiếu `email`; thêm field `"token": "x"` | Mọi ca: `422` `validation_error`; `details[].field` lần lượt là `new_password` (4 ca), `code` (4 ca), `email`, `token`. Không dòng `verification_tokens` nào bị đổi |
| PWR-13 | Lỗi gửi email | `send_email` giả ném `smtplib.SMTPException("boom")`; forgot cho demo | `200` với body giống hệt PWR-02; có 1 dòng mã mới (mã vẫn dùng được nếu người dùng nhận được ở lần gửi lại); log có bản ghi mức `ERROR` về việc gửi lỗi; không bản ghi log nào chứa 6 chữ số của mã hay email người nhận |
| PWR-14 | `email_service.send_email` | Thay `smtplib.SMTP` bằng lớp giả ghi lại lời gọi. (a) Settings: host `smtp.gmail.com`, port 587, username `bot@gmail.com`, password `app-pass`, `SMTP_FROM` rỗng, TLS bật. (b) `SMTP_USE_TLS = False`, `SMTP_FROM = "noreply@smartworkout.local"`, username rỗng | (a) `SMTP("smtp.gmail.com", 587, timeout=10.0)`; gọi `starttls()`, `login("bot@gmail.com", "app-pass")`, `send_message` một lần với thư có `From = bot@gmail.com`, `To`, `Subject` đúng, nội dung UTF-8 có dấu tiếng Việt đọc lại đúng. (b) không gọi `starttls`, không gọi `login`; `From = noreply@smartworkout.local` |
| PWR-15 | `rate_limit_service` | Redis giả. (a) `hit("k", 3, 60)` 4 lần; (b) `hit` khoá khác; (c) `increment("a", 100)` 2 lần rồi `clear("a")` rồi `increment("a", 100)`; (d) Redis giả ở chế độ lỗi | (a) 3 lần đầu `allowed = True`, lần 4 `allowed = False` và `retry_after` trong `[1, 60]`; TTL được đặt ở lần đầu (60). (b) khoá khác không bị ảnh hưởng. (c) trả 1, 2, rồi 1. (d) `hit` và `increment` ném `RedisError` (không nuốt lỗi) |
| PWR-16 | OpenAPI và cấu hình | `GET /openapi.json`; đọc `backend/.env.example` | Có `post` cho `/api/v1/auth/forgot-password` và `/api/v1/auth/reset-password`, tag `Auth` (tag sẵn có của router), `description` bắt đầu bằng "Quyền: **công khai**."; schema request có đúng các field ở mục 2.1. `.env.example` có đủ 9 biến `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_USE_TLS`, `SMTP_TIMEOUT_SECONDS`, `PASSWORD_RESET_CODE_TTL_MINUTES`, `PASSWORD_RESET_MAX_ATTEMPTS`; giá trị `SMTP_PASSWORD` rỗng |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (nhóm chốt 16/12/2026, kèm căn cứ):**

1. **Mã 6 chữ số, không phải token dài.** Người dùng gõ mã trên điện thoại; link `smartworkout://` thường không bấm được trong Gmail. Doc 04 §4.8 đã sửa theo.
2. **Băm mã bằng HMAC-SHA256** với khoá `JWT_SECRET_KEY` trên chuỗi `"{token_id}:{code}"`. `token_id` do ứng dụng sinh trước khi ghi, để hai mã trùng số (của hai user, hoặc của cùng user ở hai lần) không vi phạm `uq_verification_tokens_token_hash`. HMAC để lộ DB thôi thì không dò được mã. Sinh và băm nằm trong `security.py` (doc 04 §8.1), vì vậy `allow_core_changes: yes`.
3. **Mã lỗi** chỉ dùng mã đã đăng ký: `verification_token_invalid` (400, mới), `validation_error`, `rate_limit_exceeded`, `service_unavailable`, cùng `token_invalid`/`invalid_credentials` khi kiểm lại bằng `/auth/me` và `/auth/login`.
4. **Chống dò email**: `forgot-password` trả cùng body cho mọi email; email gửi trong background task; `reset-password` trả cùng thông điệp 400 cho mọi trường hợp không hợp lệ.
5. **Ai nhận được mã**: chỉ user `status = 'active'` chưa xoá (kể cả đang khoá tạm vì brute-force). `locked` (admin khoá), `disabled`, `pending_verification` không nhận mã: tài khoản bị khoá do quản trị chỉ quản trị mở (doc 04 §6.2); tài khoản chờ xác thực phải xác thực email trước. Đặt lại thành công thì xoá `locked_until`, vì người dùng đã chứng minh sở hữu email.
6. **Redis**: lỗi Redis ở `forgot-password` thì bỏ qua giới hạn (gửi email không đổi tài khoản); lỗi Redis ở `reset-password` thì trả 503, vì giới hạn 5 lần sai là thứ bảo vệ mã 6 chữ số.
7. **Tài khoản chỉ OAuth** đặt được mật khẩu lần đầu bằng luồng này (doc 04 §4.7, §4.8).
8. **Không ghi `login_attempts`, không ghi audit log**: đây không phải đăng nhập và không phải thao tác quản trị.
9. **SMTP thật trên staging**: sau khi module merge, owner thêm vào `.env` của máy staging (`docker-compose.prod.yml` đọc `env_file: .env`) các biến `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USERNAME=<gmail>`, `SMTP_PASSWORD=<App Password>`, rồi khởi động lại backend. Chưa thêm thì `forgot-password` trả 503 (an toàn).
10. **Không sửa file core ngoài `config.py` và `security.py`.** Không sửa `tests/conftest.py`, `exceptions.py`, `redis_client.py`, `main.py`. Thấy bắt buộc phải sửa thì dừng lại và hỏi.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Có làm tiếp `POST /auth/verify-email` và nhánh `REQUIRE_EMAIL_VERIFICATION=true` bằng `email_service` của module này không?
- **Q2.** Có áp `rate_limit_service` cho `rl:login:ip` và `rl:register:ip` (doc 04 §6.3, hạn chế NFR-S6 của báo cáo) ở một module riêng không?
