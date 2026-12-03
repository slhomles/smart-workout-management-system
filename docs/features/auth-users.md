---
module: auth-users
branch: feat/add-auth-users-api
commit_scope: auth
owner: member3
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: Auth & Users – tài khoản, phiên đăng nhập, quản trị người dùng

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module này hoàn thiện phần backend xác thực và phân quyền theo `docs/architecture/04-auth-strategy.md`. Nó không thuộc chức năng đánh số nào của đề tài (`feature = null`), nhưng mọi chức năng 1–7 đều cần nó:

- Người dùng đăng ký tài khoản, đăng nhập, xoay vòng token, đăng xuất trên một thiết bị hoặc mọi thiết bị, xem và sửa hồ sơ hiển thị, đổi mật khẩu.
- Admin xem danh sách và chi tiết người dùng, gán vai trò, khoá và mở khoá tài khoản. Quyền được kiểm tra bằng permission, không dựa vào tên role (doc 04 §2.4).

Hiện trạng code (đã merge cùng Core):
- Đã có `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, nằm ở `app/api/v1/endpoints/auth.py`, `app/services/auth_service.py`, `app/crud/auth.py`, `app/schemas/auth.py`, `app/models/auth.py`. Test ở `tests/integration/test_auth_api.py`, nhưng **chưa gắn marker `tc`**.
- Module này giữ nguyên hành vi đã có, gắn TC cho chúng (thêm marker hoặc thêm test, **không xoá test cũ**), và bổ sung các endpoint còn thiếu ở mục 2.

## 2. Phạm vi

| Method | Path | Mô tả | Quyền (permission) |
|---|---|---|---|
| POST | `/api/v1/auth/register` | Đăng ký: tạo `users` + `user_profiles` + `user_roles(user)` trong **một transaction**. `201` + `Location: /api/v1/users/{id}` | public |
| POST | `/api/v1/auth/login` | (đã có) Đăng nhập, tạo hoặc nhận diện thiết bị, ghi `login_attempts`, chống brute-force | public |
| POST | `/api/v1/auth/refresh` | (đã có) Xoay vòng refresh token, phát hiện token bị dùng lại | public (cần refresh token) |
| POST | `/api/v1/auth/logout` | (đã có) Thu hồi refresh token hiện tại, idempotent | đăng nhập |
| POST | `/api/v1/auth/logout-all` | Thu hồi mọi refresh token chưa thu hồi trên mọi thiết bị của user (`revoke_reason='logout'`) | đăng nhập |
| GET | `/api/v1/auth/me` | (đã có) Tài khoản, hồ sơ, roles và permissions | đăng nhập |
| PATCH | `/api/v1/auth/me` | Sửa `display_name`, `full_name`, `locale`, `timezone`, `unit_system` | đăng nhập |
| PATCH | `/api/v1/auth/change-password` | Đổi mật khẩu; thu hồi mọi refresh token (`password_changed`) | đăng nhập |
| GET | `/api/v1/users` | Danh sách người dùng chưa xoá, `Page[UserAdminOut]`, cursor; lọc `status` | `user:read` |
| GET | `/api/v1/users/{user_id}` | Chi tiết người dùng | `user:read` |
| PUT | `/api/v1/users/{user_id}/roles` | Thay thế tập role của user | `role:assign` |
| POST | `/api/v1/users/{user_id}/lock` | Khoá tài khoản (`status='locked'`) và thu hồi refresh token (`admin_revoked`) | `user:lock` |
| POST | `/api/v1/users/{user_id}/unlock` | Mở khoá (`status='active'`, `locked_until=NULL`) | `user:lock` |

- Tiền tố route `/auth`, `/users` theo doc 05 §6.3 (dòng Auth & Users), đặt dưới `/api/v1`.
- Layout (doc 05 §6.2):
  - Mở rộng `endpoints/auth.py`, `schemas/auth.py`, `services/auth_service.py`, `crud/auth.py`.
  - Tạo mới `endpoints/users.py`, `schemas/user.py`, `services/user_service.py`.
  - Thêm **đúng một dòng** `include_router(users.router)` vào `api/v1/router.py`, đúng thứ tự bảng chữ cái (doc 05 §9.4).
  - Test: `tests/integration/test_auth_api.py` (bổ sung) và `tests/integration/test_users_api.py`.
- Bảng DB dùng (data-dictionary, schema `auth`):
  - Đọc/ghi: `auth.users`, `auth.user_profiles`, `auth.user_roles`, `auth.user_devices`, `auth.refresh_tokens`, `auth.login_attempts`.
  - Chỉ đọc: `auth.roles`, `auth.permissions`, `auth.role_permissions`.
  - Chỉ đọc view hệ thống `pg_catalog.pg_timezone_names` để kiểm tra `timezone`.
- Dùng lại code core, không viết lại:
  - Từ `app/core/security.py`: `hash_password`, `verify_password`, `generate_refresh_token`, `hash_token`, `create_access_token`.
  - Từ `app/core/dependencies.py`: `get_current_user`, `require_permission`.
  - Từ `app/services/permission_service.py`: `get_role_codes`, `get_permissions`, `invalidate_permissions`.
  - Từ `app/schemas/base.py`: `Page`, `build_page`, `decode_keyset_cursor`, `ERROR_RESPONSES`.
  - Từ `app/core/exceptions.py`: `AppException`, `NotFoundError`, `ConflictError`, `UnauthorizedError`, `DataValidationError`.

## 3. Ngoài phạm vi

- `POST /auth/verify-email`, `POST /auth/forgot-password`, `POST /auth/reset-password`, và nhánh `REQUIRE_EMAIL_VERIFICATION=true` của register. Chưa có hạ tầng gửi email, và status của `token_invalid` đang mâu thuẫn (câu hỏi Q1, Q2).
- `GET /auth/devices`, `DELETE /auth/devices/{device_id}`, `PUT /auth/devices/{device_id}/push-token`: chờ đăng ký mã 404 (câu hỏi Q3).
- Rate limit Redis `rl:*` (doc 04 §6.3) và giới hạn đăng nhập theo IP (§6.2). Mã `rate_limit_exceeded` đã có, nhưng phần này để một nhánh sau cho gọn phạm vi.
- OAuth Apple/Facebook (OAuth Google làm ở nhánh riêng `feat/add-google-sign-in`, doc 04 §4.11), 2FA, `premium`, thu hồi tức thời access token (doc 04 §12).
- `PATCH /users/{id}` (`user:update`) và `DELETE /users/{id}` (`user:delete`): doc 04 §4.1 chưa đặc tả.
- Job dọn dẹp `refresh_tokens`/`login_attempts` (doc 04 §6.5).
- Sửa file core (`app/core/*`, `app/middleware/*`, `app/schemas/base.py`, `app/main.py`, `tests/conftest.py`). Fixture riêng của module được định nghĩa ngay trong file test.
- Frontend React Native.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/architecture/04-auth-strategy.md` (toàn bộ; đặc biệt §2, §3.3, §4, §6.1, §6.2, §9).
- `docs/architecture/Claude_api_respone.md` §1–§5, §8, §10, §10.1, §11 (`423` cho login).
- `docs/architecture/05-tooling-workflow.md` §2.2, §2.3, §2.6, §6, §9.4, §10.
- `docs/database/data-dictionary.md`, phần schema `auth`: ràng buộc `ck_users_email_format`, `uq_users_email_alive`, `ck_user_profiles_display_name`, `ck_user_profiles_locale`, `ck_user_roles_expiry`, `ck_refresh_tokens_revoke`.
- `database/postgresql/seeds/01_rbac.sql`, `90_test_users.sql`; `docs/database/test-dataset.md` §2, §3.
- `docs/features/core.md` (chữ ký `CurrentUser`, fixture `db`/`client`/`auth_headers`).
- Code hiện có: các file auth ở mục 1, `app/core/dependencies.py`, `app/services/permission_service.py`, `app/schemas/base.py`, `tests/integration/test_auth_api.py`.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test gắn `@pytest.mark.tc("<ID>")` và tất cả các test đó pass.

Quy ước chung:
- Persona lấy theo test-dataset §2. UUID có dạng `5eed0000-0000-4000-8000-0000000000NN`, gọi tắt là `…NN`. Mật khẩu chung `Demo@123`.
- Mọi test dùng fixture `client`/`db` (transaction rollback). Đọc DB để kiểm chứng thì đọc qua `db`.
- Mọi lỗi phải có body đúng một key `error` gồm `code`, `message`, `details` (list) và `request_id` (bằng header `X-Request-ID`).

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| AUTH-01 | `POST /api/v1/auth/register` | (a) `{email:"moi.user@example.com", password:"Moi@12345", display_name:"Mới", full_name:"Người Mới"}`; (b) email `deleted@smartworkout.local` (tài khoản đã xoá mềm) | Cả hai: `201`; header `Location = /api/v1/users/{id}` với `id` là UUID trong body; body có đúng các key `id, email, display_name, full_name, roles, status`; `roles == ["user"]`; `status == "active"`; không có `password_hash`/`password`. DB có 1 `users` (`password_hash` khác mật khẩu gốc, `email_verified_at` không null), 1 `user_profiles`, 1 `user_roles` role `user`. Sau đó `POST /auth/login` bằng thông tin vừa đăng ký trả `200`; với (b), `user.id` khác `…14` |
| AUTH-02 | `POST /api/v1/auth/register` | Email trùng tài khoản chưa xoá: `demo@smartworkout.local` và `DEMO@SmartWorkout.Local` | `409`; `error.code = "email_already_exists"`; không có user mới (đếm `auth.users` theo email không đổi) |
| AUTH-03 | `POST /api/v1/auth/register` | Lần lượt: password `"abcdefgh"` (không có số), `"12345678"` (không có chữ), `"Ab1"` (ngắn), `"Aa1" + "é"*35` (38 ký tự nhưng 73 byte UTF-8); email `"khong-phai-email"`; thiếu `display_name`; `display_name = "   "`; có thêm field `"status":"active"` | Mọi ca: `422`; `error.code = "validation_error"`; `error.details` có phần tử với `field` lần lượt là `password`, `email`, `display_name`, `status`; không có user nào được tạo |
| AUTH-04 | `POST /api/v1/auth/login` | (a) demo, `device.platform="android"`, không có `device_id`; (b) demo kèm `device.device_id` = id thiết bị "Pixel 8 của An" (đọc từ DB); (c) demo kèm `device_id` của thiết bị "iPhone 15 Pro" (thuộc power@) | `200` cả 3 ca; `token_type="bearer"`; `expires_in=1800`; `user.id="…03"`; `user.roles=["user"]`; không có key `success`/`data`. `auth.refresh_tokens` có dòng với `token_hash = sha256(refresh_token)` và không cột nào chứa token gốc. `auth.login_attempts` có thêm dòng `succeeded=true` của `…03`. (b) `device_id` trả về bằng id Pixel; (a) và (c) tạo thiết bị mới thuộc `…03` (id khác thiết bị của power@) |
| AUTH-05 | `POST /api/v1/auth/login` | Sai mật khẩu demo; email không tồn tại; `deleted@`; `oauth@` (không có mật khẩu); `disabled@`; `pending@`; `locked@` (mật khẩu đúng) | 4 ca đầu: `401` `invalid_credentials` với cùng `message`. disabled: `403` `account_disabled`. pending: `403` `email_not_verified`. locked: `423` `account_locked`, `details[0].code = "retry_after_seconds"`, `int(details[0].message) > 0`. Mỗi lần thử ghi đúng 1 dòng `login_attempts` (`succeeded=false`, `failure_reason` tương ứng) |
| AUTH-06 | `POST /api/v1/auth/login` (brute-force) | newbie sai mật khẩu 5 lần liên tiếp, sau đó đăng nhập đúng mật khẩu | 5 lần đầu: `401` `invalid_credentials`. Lần 6: `423` `account_locked`, có `details[0].code="retry_after_seconds"`. `users.locked_until` của `…08` > `now()` |
| AUTH-07 | `POST /api/v1/auth/refresh` | Gửi `seed-refresh-demo-2`; gửi lại `seed-refresh-demo-2`; gửi refresh token mới nhận ở lần 1 | Lần 1: `200`, có `access_token`, `refresh_token` (khác token cũ), `expires_in=1800`, `device_id` = id thiết bị Pixel; không có key `user`. Token cũ có `revoke_reason='rotated'`; token mới cùng `family_id`, `parent_token_id` = token cũ. Lần 2: `401` `token_reused`. Lần 3: `401` `token_invalid` (cả family đã `reuse_detected`) |
| AUTH-08 | `POST /api/v1/auth/refresh` | `seed-refresh-demo-1`; `seed-refresh-dung-exp`; `seed-refresh-locked-2`; `seed-refresh-disabled-1`; `"khong-ton-tai"`; body rỗng `{}` | Lần lượt `401` `token_reused`, `401` `token_expired`, `401` `token_invalid`, `401` `token_invalid`, `401` `token_invalid`, `422` `validation_error` (`details[].field = "refresh_token"`) |
| AUTH-09 | `POST /api/v1/auth/logout` | Đăng nhập demo, logout 2 lần bằng refresh token vừa nhận; sau đó dùng access token demo logout `seed-refresh-power-ios` (token của user khác) | Lần 1: `200` `{"is_revoked": true}`. Lần 2: `200` `{"is_revoked": false}`. Refresh bằng token đó: `401` `token_invalid`. Token của power: `200` `{"is_revoked": false}`, và `POST /auth/refresh` với `seed-refresh-power-ios` vẫn `200` |
| AUTH-10 | `POST /api/v1/auth/logout-all` | Đăng nhập demo (được token A); đếm N = số refresh token chưa thu hồi của demo qua `db` (N gồm A và `seed-refresh-demo-2`); gọi logout-all bằng access token của lần đăng nhập A | `200`; body đúng `{"revoked_count": N}`. Mọi token đó có `revoke_reason='logout'`. Refresh bằng A và bằng `seed-refresh-demo-2`: `401` `token_invalid`. Token của power@ không bị ảnh hưởng (`seed-refresh-power-web` refresh `200`) |
| AUTH-11 | `GET /api/v1/auth/me` | `auth_headers("demo")`, `auth_headers("trainer")`, `auth_headers("editor")` | `200` cả ba. demo: `id="…03"`, `display_name="An"`, `full_name="Nguyễn Văn An"`, `locale="vi-VN"`, `timezone="Asia/Ho_Chi_Minh"`, `unit_system="metric"`, `status="active"`, `roles=["user"]`, `permissions` chứa `workout:manage_own`, không chứa `user:read`; không có key `password_hash`. trainer: `roles=["user"]`, không có `exercise:create`. editor: `roles=["content_editor"]`, có `exercise:create`, không có `workout:manage_own` |
| AUTH-12 | `PATCH /api/v1/auth/me` | newbie gửi `{display_name:"Mai Đỗ", unit_system:"imperial", timezone:"Asia/Tokyo"}`, sau đó gửi `{full_name:null}` | Lần 1: `200`, body cùng shape với `GET /auth/me`, có các giá trị mới; `full_name="Đỗ Ngọc Mai"` và `locale="vi-VN"` giữ nguyên. Lần 2: `200`, `full_name=null`, `display_name` vẫn là `"Mai Đỗ"`. `GET /auth/me` sau đó trả đúng các giá trị này |
| AUTH-13 | `PATCH /api/v1/auth/me` | Lần lượt: `display_name:"   "`; `display_name` dài 51 ký tự; `display_name:null`; `locale:"vietnamese"`; `timezone:"Mars/Olympus"`; `unit_system:"stone"`; field lạ `email:"x@y.z"` | Mọi ca: `422` `validation_error`, `details[].field` lần lượt là `display_name`, `display_name`, `display_name`, `locale`, `timezone`, `unit_system`, `email`. `auth.user_profiles` của `…08` không đổi |
| AUTH-14 | `PATCH /api/v1/auth/change-password` | demo (`auth_headers`) gửi `{current_password:"Demo@123", new_password:"Moi@12345"}` | `200`, body cùng shape `GET /auth/me` (`id="…03"`). `users.password_changed_at` của `…03` được cập nhật. Mọi refresh token trước đó của demo (gồm `seed-refresh-demo-2`) có `revoke_reason='password_changed'`, và refresh bằng `seed-refresh-demo-2` trả `401` `token_invalid`. Login `Demo@123` trả `401` `invalid_credentials`; login `Moi@12345` trả `200` |
| AUTH-15 | `PATCH /api/v1/auth/change-password` | Sai `current_password` (`"Sai@1234"`); `new_password:"abcdefgh"`; thiếu `current_password` | Lần lượt: `401` `invalid_credentials`; `422` `validation_error` (`field="new_password"`); `422` `validation_error` (`field="current_password"`). Cả ba ca: `password_hash` không đổi (login `Demo@123` vẫn `200`), `seed-refresh-demo-2` chưa bị thu hồi |
| AUTH-16 | `GET /api/v1/users` | admin: (a) không tham số; (b) `limit=5`, lần theo `next_cursor` đến hết; (c) `status=locked` | `200`, `Page[UserAdminOut]`. (a) số phần tử = min(20, số user `deleted_at IS NULL` đếm qua `db`), không có `…14`, sắp xếp `created_at` giảm dần. Mỗi phần tử có đúng các key `id, email, status, email_verified_at, locked_until, display_name, full_name, locale, timezone, unit_system, roles, created_at` (không có `password_hash`). (b) mỗi trang ≤ 5; trang cuối có `has_more=false`, `next_cursor=null`; tổng id gộp lại không trùng và bằng số user chưa xoá. (c) mọi phần tử có `status="locked"`, có `…12` |
| AUTH-17 | `GET /api/v1/users` | admin: `limit=0`; `limit=101`; `cursor=!!!khong-phai-cursor`; `status=premium` | Mọi ca: `422` `validation_error`; `details[].field` lần lượt là `limit`, `limit`, `cursor`, `status` |
| AUTH-18 | `GET /api/v1/users/{user_id}` | admin xem `…03`, `…16`; xem `…14` (đã xoá mềm); UUID ngẫu nhiên; `"abc"` | `…03`: `200`, `email="demo@smartworkout.local"`, `roles=["user"]`, `display_name="An"`. `…16`: `200`, `roles=["user"]` (role hết hạn bị bỏ). `…14` và UUID ngẫu nhiên: `404` `user_not_found`. `"abc"`: `422` `validation_error` (`field="user_id"`) |
| AUTH-19 | `PUT /api/v1/users/{user_id}/roles` | Trước khi gọi, ghi key Redis `perm:…08` = `"[]"`. admin PUT `…08` `{roles:["user","content_editor"]}`; admin PUT `…16` `{roles:["user","content_editor"]}`; gọi lại PUT `…08` với cùng body. Teardown xoá key `perm:…08`, `perm:…16` | `200`, body `UserAdminOut`, `roles=["content_editor","user"]`. DB `user_roles` của `…08` có `content_editor` với `granted_by="…01"`. Dòng `content_editor` của `…16` có `expires_at IS NULL` (được kích hoạt lại, không lỗi trùng khoá). Key `perm:…08` không còn trong Redis. Sau đó `GET /auth/me` của newbie có `exercise:create`. Lần PUT lặp lại vẫn `200` với cùng kết quả |
| AUTH-20 | `PUT /api/v1/users/{user_id}/roles` | admin gửi: `{roles:["content_editor"]}` (thiếu `user`); `{roles:["premium"]}`; `{roles:[]}`; PUT cho `…14`; admin PUT chính mình (`…01`) `{roles:["user"]}` (admin là admin duy nhất trong seed) | 3 ca đầu: `422` `validation_error` (`field` bắt đầu bằng `roles`). `…14`: `404` `user_not_found`. Tự gỡ admin cuối cùng: `409` `conflict`; `…01` vẫn giữ role `admin` |
| AUTH-21 | `POST /api/v1/users/{user_id}/lock` | Lấy access token demo trước; admin lock `…03` | `200`, `UserAdminOut` có `status="locked"`. Mọi refresh token chưa thu hồi của demo có `revoke_reason='admin_revoked'`, và refresh `seed-refresh-demo-2` trả `401` `token_invalid`. Access token demo lấy trước đó gọi `GET /auth/me` trả `401` `token_invalid`. Login demo đúng mật khẩu trả `423` `account_locked` |
| AUTH-22 | `POST /api/v1/users/{user_id}/unlock` | admin unlock `…12` (locked@) | `200`, `status="active"`, `locked_until=null`. Sau đó login `locked@` với `Demo@123` trả `200` |
| AUTH-23 | `lock` / `unlock` (lỗi) | admin lock UUID ngẫu nhiên; lock `…14`; admin tự lock `…01`; unlock `…13` (disabled) | Hai ca đầu: `404` `user_not_found`. Tự khoá: `409` `conflict`, `…01` vẫn `active`. Unlock disabled: `409` `conflict`, `…13` vẫn `disabled` |
| AUTH-24 | Endpoint cần đăng nhập | Không gửi `Authorization` tới: `POST /auth/logout`, `POST /auth/logout-all`, `GET /auth/me`, `PATCH /auth/me`, `PATCH /auth/change-password`, `GET /users`, `GET /users/{…03}`, `PUT /users/{…03}/roles`, `POST /users/{…03}/lock`, `POST /users/{…03}/unlock` (body hợp lệ nếu endpoint cần body) | Mọi ca: `401`; `error.code = "token_invalid"`; header `WWW-Authenticate: Bearer`; DB không đổi |
| AUTH-25 | Endpoint `/users/*` thiếu permission | `auth_headers("demo")` (role `user`) và `auth_headers("editor")` (role `content_editor`) gọi 5 endpoint `/users*` như AUTH-24 | Mọi ca: `403`; `error.code = "permission_denied"`; role và `status` của `…03` không đổi |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Mã lỗi** chỉ dùng mã có trong `Claude_api_respone.md` §10/§10.1: `invalid_credentials`, `token_expired`, `token_invalid`, `token_reused`, `account_disabled`, `email_not_verified`, `account_locked` (423, có ngoại lệ ở §11), `permission_denied`, `user_not_found`, `email_already_exists`, `conflict`, `validation_error`. Thiếu token dùng `token_invalid` như `get_current_user` hiện có. Chữ hoa trong doc 04 §5 viết lại thành chữ thường theo CLAUDE.md §3.1.
2. **Mật khẩu yếu → `422 validation_error`**, `details[].field = "password"` (register) hoặc `"new_password"` (change-password). Không dùng `weak_password` vì mã này chưa có trong §10 (CLAUDE.md §3.1), xem Q4.
   - Chính sách theo doc 04 §6.1: 8–72 **byte** UTF-8, có ít nhất 1 chữ cái và 1 chữ số.
   - Validator đặt ở `app/schemas/auth.py`, dùng chung cho register và change-password. Không sửa `core/security.py`.
3. **Email của register** được kiểm tra bằng regex trùng `ck_users_email_format` (`^[^@\s]+@[^@\s]+\.[^@\s]+$`), tối đa 254 ký tự. Không dùng `EmailStr`, vì `email-validator` không có trong `requirements.txt` (`allow_new_dependencies: no`).
   - Trước khi insert, service kiểm tra trùng bằng `crud.get_user_by_email` (citext, `deleted_at IS NULL`) rồi ném `ConflictError("email_already_exists", ...)`. Không để `IntegrityError` của `uq_users_email_alive` thành `conflict`.
4. **Register** dùng nhánh `REQUIRE_EMAIL_VERIFICATION=false` (mặc định dev, doc 04 §4.2): `status='active'`, `email_verified_at=now()`. Không trả token.
   - Body trả về đúng doc 04 §4.2: `{id, email, display_name, full_name, roles, status}`.
   - `Location: /api/v1/users/{id}` theo `Claude_api_respone.md` §4, dạng `/api/v1/<resource>/<id>`.
   - Schema request dùng `extra="forbid"` để chặn gán `status`/`roles` từ client.
   - Nhánh `true` ngoài phạm vi (Q1).
5. **`PATCH /auth/me`**:
   - Chỉ cập nhật field có trong request (`model_fields_set`). Gửi `null` cho `full_name` là xoá giá trị.
   - `display_name` 1–50 ký tự, không rỗng sau `strip` (`ck_user_profiles_display_name`), không được `null`.
   - `locale` theo regex `^[a-z]{2}(-[A-Z]{2})?$` (`ck_user_profiles_locale`).
   - `unit_system` theo enum `UnitSystem`.
   - `timezone` hợp lệ khi có trong `pg_catalog.pg_timezone_names`. Kiểm tra trong service và ném `DataValidationError` với `field="timezone"`. Cách này không cần `tzdata`/`zoneinfo` trên Windows.
   - `extra="forbid"`. Response cùng schema `MeResponse` (PATCH trả resource sau cập nhật, §4).
6. **`PATCH /auth/change-password`** giữ đúng route và method của doc 04 §4.1/§4.7 (xem Q5).
   - Trả `200` + `MeResponse` (PATCH trả resource).
   - Sai `current_password` → `401 invalid_credentials`.
   - Thành công: cập nhật `password_hash`, `password_changed_at = now()`, thu hồi mọi refresh token chưa thu hồi của mọi thiết bị (`password_changed`), gọi `invalidate_permissions`.
   - Không viết TC "access token cũ bị từ chối sau khi đổi mật khẩu". Trong fixture rollback, `now()` của PostgreSQL là thời điểm bắt đầu transaction, sớm hơn `iat` nên test sẽ sai lệch. Logic này đã thuộc `get_current_user` của core.
7. **`POST /auth/logout-all`** là hành động, trả `200` `{"revoked_count": int}` (§4 "POST hành động → kết quả hành động"), `revoke_reason='logout'`. Schema đặt tên `RevokedTokensResponse`. `POST /auth/logout` giữ `{"is_revoked": bool}` như hiện có.
8. **`UserAdminOut`**: `{id, email, status, email_verified_at, locked_until, display_name, full_name, locale, timezone, unit_system, roles, created_at}`.
   - `roles` là mã role còn hiệu lực, sắp xếp tăng dần, lấy qua `permission_service.get_role_codes`.
   - Không trả `password_hash` hay `phone_number`.
9. **`GET /users`**:
   - Cursor keyset theo `(created_at DESC, id DESC)` bằng `decode_keyset_cursor`/`build_page` có sẵn (lấy `limit+1`, không `COUNT(*)`).
   - `limit` mặc định 20, `ge=1, le=100`.
   - Lọc tuỳ chọn `status: UserStatus`.
   - Luôn có điều kiện `deleted_at IS NULL` (doc 04 §1).
10. **`PUT /users/{id}/roles`** thay thế toàn bộ tập role (doc 04 §4.10):
    - Body `{roles: list[RoleCode]}`, không rỗng, bắt buộc có `user`, bỏ trùng.
    - Role giữ nguyên thì giữ nguyên dòng (`granted_by`, `granted_at`).
    - Role mới thì insert với `granted_by = admin.id`, `expires_at = NULL`.
    - Role trong tập nhưng đã hết hạn (vd trainer) thì UPDATE `expires_at = NULL`, `granted_by = admin.id`, `granted_at = now()`. Không insert trùng khoá chính.
    - Role bị bỏ thì xoá dòng `user_roles`.
    - Gỡ `admin` khỏi chính mình khi mình là admin hiệu lực cuối cùng → `409 conflict`.
    - Luôn gọi `permission_service.invalidate_permissions(user_id)` (doc 04 §2.4).
11. **Lock/unlock** (doc 04 §4.10, chốt thêm):
    - `lock` áp dụng cho `active`/`locked` (idempotent): `status='locked'`, thu hồi mọi refresh token chưa thu hồi của user (`admin_revoked`).
    - `unlock` áp dụng cho `locked`, hoặc `active` còn `locked_until`: `status='active'`, `locked_until=NULL`.
    - Gọi lock/unlock trên user `disabled` hoặc `pending_verification` → `409 conflict`, không đổi gì (tránh mở khoá vô tình một tài khoản bị vô hiệu hoá).
    - Admin tự khoá chính mình → `409 conflict`.
    - Cả hai trả `200` + `UserAdminOut`.
    - Ghi log ứng dụng có `actor_id`, `target_id`, `action` cho mọi thao tác quản trị (doc 04 §4.10). Không có TC riêng.
12. **Permission**: `GET /users*` dùng `require_permission("user","read")`, PUT roles dùng `("role","assign")`, lock/unlock dùng `("user","lock")` (doc 04 §4.1). Trong `description` Swagger của từng endpoint ghi rõ public / đăng nhập / permission (doc 04 §2.4).
13. **Test và Redis**: `get_permissions` ghi cache Redis thật (`perm:{user_id}`), nhưng dữ liệu DB bị rollback sau test. Vì vậy test nào đổi role (AUTH-19, AUTH-20) PHẢI xoá key `perm:` của các persona bị chạm trong teardown. Fixture đặt trong file test, không sửa `tests/conftest.py`. Không `FLUSHDB`.
14. **Hạn chế khi test**: không được commit thật (doc 05 §10). Mọi `db.commit()` trong service chỉ release savepoint của fixture `db`. Không sửa seed.
15. Không cần thư viện mới. Không sửa file core (`allow_core_changes: no`). Nếu thấy bắt buộc phải sửa core thì dừng lại và báo, không tự sửa.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Hạ tầng gửi email (SMTP/dịch vụ nào, mock ra sao) cho `POST /auth/forgot-password` và nhánh `REQUIRE_EMAIL_VERIFICATION=true` của register. Chưa có trả lời thì để ngoài phạm vi.
- **Q2.** `POST /auth/verify-email` và `POST /auth/reset-password` với token sai/hết hạn/đã dùng: doc 04 §4.8 ghi `400 TOKEN_INVALID`, nhưng `Claude_api_respone.md` §10.1 đăng ký `token_invalid` với status **401**. Cần chốt một trong hai: sửa §10.1 cho phép 400, hoặc đăng ký mã mới (đề xuất `verification_token_invalid`, status 400).
- **Q3.** Cần đăng ký mã `device_not_found` ở §10 (đề xuất status 404) cho `DELETE /auth/devices/{device_id}` và `PUT /auth/devices/{device_id}/push-token` (thiết bị không tồn tại, đã thu hồi hoặc của người khác, doc 04 §4.9). Chưa có thì các endpoint thiết bị để ngoài phạm vi.
- **Q4.** Có đăng ký mã `weak_password` ở §10 (đề xuất status 422) như doc 04 §5 không? Nếu có thì sửa quyết định 2 và AUTH-03/AUTH-15 sau. Hiện dùng `validation_error`.
- **Q5.** Route `PATCH /auth/change-password` (doc 04) chứa động từ, trái `Claude_api_respone.md` §2 ("hành động không CRUD → sub-resource + POST"). Giữ nguyên, hay đổi thành `POST /auth/me/password` và ghi ngoại lệ vào §11? Hiện giữ theo doc 04.
- **Q6.** Rate limit `rl:register:ip`, `rl:login:ip` (doc 04 §6.2, §6.3) làm ở nhánh riêng hay gộp vào module này ở vòng sau?
