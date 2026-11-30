---
module: core
branch: feat/add-backend-core
commit_scope: core
owner: phuc
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: yes
allow_new_dependencies: no
---

# Module: Core / Shared – nền tảng backend

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Dựng nền tảng dùng chung cho mọi module backend (doc 05 §7.2, §12). Module này phải xong **trước** mọi module nghiệp vụ. Không thuộc chức năng đánh số nào của đề tài (`feature = null`). Sau module này, mọi module khác dùng được:

- cấu hình duy nhất `get_settings()`, engine async và `get_db`, `Base` có `naming_convention`, Redis async `get_redis`;
- hệ thống lỗi duy nhất (`AppException` và các lớp con, `register_exception_handlers`), trả đúng format `{error:{code,message,details,request_id}}` của `Claude_api_respone.md` §3;
- middleware `X-Request-ID` và log JSON;
- `Page[T]`, `Pagination`, `ErrorResponse`, `encode_cursor`/`decode_cursor` trong `app/schemas/base.py`;
- toàn bộ enum ở `app/models/enums.py`, khớp DB;
- `security.py` (JWT access token, bcrypt, SHA-256 token) và `dependencies.py` (`get_current_user`, `require_permission`), theo doc 04 §8;
- `main.py` có app factory, router `api/v1`, health check thật;
- Alembic baseline `0001_baseline`;
- `tests/conftest.py` có các fixture `client`, `db` (rollback), `auth_headers(persona)`.

## 2. Phạm vi

| Method | Path | Mô tả | Quyền (permission) |
|---|---|---|---|
| GET | `/api/v1/health` | Kiểm tra thật PostgreSQL (`SELECT 1`), Redis (`PING`) và AI service (`GET {AI_SERVICE_URL}/health`; lỗi chỉ đánh dấu `degraded`) | public |

Các file phải tạo hoặc thay thế (doc 05 §7.2, đúng thứ tự):

| # | File | Nội dung bắt buộc |
|:-:|---|---|
| 1 | `app/core/config.py` | `Settings` (pydantic-settings v2, `model_config = SettingsConfigDict(...)`) + `get_settings()` có `lru_cache`. Thêm `CORS_ORIGINS: list[str]`, `REQUIRE_EMAIL_VERIFICATION: bool = False`, `LOGIN_MAX_FAILED_ATTEMPTS = 5`, `LOGIN_LOCK_MINUTES = 15`, `LOGIN_ATTEMPT_WINDOW_MINUTES = 15`, `PERMISSION_CACHE_TTL_SECONDS = 300`. Nếu `APP_ENV != "development"` mà `JWT_SECRET_KEY` là `change-this-secret-key` hoặc ngắn hơn 32 ký tự thì khởi tạo `Settings` phải ném lỗi (doc 04 §6.4). `*` trong CORS chỉ được dùng khi `APP_ENV=development` (doc 05 §7.3). Biến mới cập nhật vào `backend/.env.example` |
| 2 | `app/core/database.py` | Engine async, `async_session`, `get_db`, `Base(DeclarativeBase)` có `MetaData(naming_convention=...)` theo `pk_/fk_/uq_/ck_/ix_` (design-overview). Không gọi `create_all`. Không khởi tạo Mongo |
| 3 | `app/core/redis_client.py` | Client `redis.asyncio` dùng chung + `get_redis()` |
| 4 | `app/core/exceptions.py` | `AppException(status_code, code, message, details=None, headers=None)`; các lớp con `NotFoundError(code="not_found", message=...)`, `ConflictError(code="conflict", ...)`, `UnauthorizedError` (401, kèm header `WWW-Authenticate: Bearer`), `ForbiddenError` (403, `permission_denied`), `BadRequestError` (400, `bad_request`), `ValidationAppError` (422, `validation_error`); `register_exception_handlers(app)` bắt `AppException`, `RequestValidationError`, `StarletteHTTPException` (→ `http_<status>`), `IntegrityError` (`uq_*` → 409 `conflict`; `ck_*` → 422 `validation_error`; `fk_*` hoặc không rõ → 409 `conflict`) và `Exception` (→ 500 `internal_error`, message chung, log đầy đủ ở server) |
| 5 | `app/middleware/logging.py` | Middleware `X-Request-ID` và log JSON (mục 6) |
| 6 | `app/schemas/base.py` | `ErrorDetail{field,message,code}`, `ErrorBody{code,message,details,request_id}`, `ErrorResponse{error}`, `Pagination{next_cursor: str \| None, has_more: bool}`, `Page[T]{data: list[T], pagination}`, `encode_cursor(dict) -> str`, `decode_cursor(str) -> dict` (base64 URL-safe của JSON). **Không** có `BaseResponse`, `PaginatedResponse`, `success`, `total`, `page` |
| 7 | `app/models/enums.py` | Toàn bộ 28 enum ở doc 05 §2.3 (`StrEnum`, giá trị trùng DB) |
| 8 | `app/core/security.py` | Theo doc 04 §8.2: `hash_password`, `verify_password`, `create_access_token(*, user_id, roles, device_id)`, `decode_access_token`, `generate_refresh_token`, `hash_token`. Bỏ `create_refresh_token` dạng JWT và bỏ `decode_token` nuốt lỗi |
| 9 | `app/core/dependencies.py` | Theo doc 04 §8.3: `HTTPBearer(auto_error=False)`, `get_current_user`, `require_permission(resource, action)`. Kèm `app/services/permission_service.py::get_permissions(db, user_id)` có cache Redis `perm:{user_id}` |
| 10 | `app/main.py` + `app/api/v1/router.py` | `create_app()` gắn CORS (từ settings), middleware, `register_exception_handlers`, `api_v1_router` với prefix `/api/v1`; `app = create_app()`. Xoá endpoint `/` và `/health` đang hard-code. `router.py` xoá các dòng comment module cũ (có `nutrition`), chỉ `include_router` cho health (`tags=["Health"]`) |
| 11 | `app/api/v1/endpoints/health.py`, `app/schemas/health.py`, `app/services/health_service.py` | Endpoint mỏng, logic kiểm tra nằm ở service (doc 05 §6.1) |
| 12 | `backend/alembic.ini`, `backend/alembic/env.py`, `backend/alembic/versions/0001_baseline.py` | `env.py` async, `include_schemas=True`, `target_metadata = Base.metadata`; revision `0001_baseline` rỗng (doc 05 §8.1) |
| 13 | `backend/tests/conftest.py` | Fixture `client`, `db`, `auth_headers` (mục 6) |

- Bảng/view DB được **đọc** (không ghi): `auth.users`, `auth.user_roles`, `auth.roles`, `auth.role_permissions`, `auth.permissions`, `auth.refresh_tokens` (chỉ để kiểm chứng `hash_token`), `pg_catalog.pg_enum`/`pg_type` (đối chiếu enum).
- Test được ghi vào `auth.roles` để kích hoạt `IntegrityError`, nhưng **chỉ trong transaction rollback**.

## 3. Ngoài phạm vi

- Mọi endpoint `/auth/*` và `/users/*`, model/crud SQLAlchemy của schema `auth`: thuộc module `auth-users`. Core chỉ đọc `auth.*` bằng `text()` tối thiểu, đủ cho `get_current_user` và `permission_service`. Module auth sau này có thể thay bằng crud của mình nhưng phải giữ nguyên chữ ký hàm.
- Rate limit (doc 04 §6.3), khoá tài khoản brute-force, luồng refresh/rotation.
- Chạy `alembic stamp head` lên DB dùng chung trên VM. Test không được stamp. Việc stamp do Core owner làm tay sau khi báo nhóm (doc 05 §8.2).
- Sửa `docker-compose.yml` (healthcheck/depends_on): hạ tầng đã chuyển lên VM, không kiểm chứng được bằng pytest.
- MongoDB, S3, `app/mocks/*`, `docs/api/openapi.json`, frontend, mô hình AI.
- Nhánh trả `503` của health check: chờ câu hỏi mở Q1 (mục 6).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/architecture/05-tooling-workflow.md` §2.3 (enum), §6, §7 (toàn bộ), §8.1, §10, §12.
- `docs/architecture/Claude_api_respone.md` (toàn bộ; §3, §6, §8, §10).
- `docs/architecture/04-auth-strategy.md` §2.4, §3.1, §6.4, §8, §9.
- `database/postgresql/schemas/02_auth.sql` (cột `status`, `deleted_at`, `password_changed_at`; `user_roles.expires_at`; ràng buộc `uq_roles_code`, `ck_roles_code_format`), các file `schemas/*.sql` có `CREATE TYPE` (đối chiếu enum).
- `database/postgresql/seeds/01_rbac.sql`, `90_test_users.sql`; `docs/database/test-dataset.md` §2, §3.
- `docs/database/design-overview.md` (quy ước đặt tên ràng buộc).
- `backend/.env.example`.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test gắn `@pytest.mark.tc("<ID>")` và tất cả các test đó pass.

Quy ước chung cho các TC dùng "route test": test tự dựng một app bằng `create_app()` rồi gắn thêm route chỉ dùng trong test (vd `/_t/protected`). Route này **không** được đăng ký trong `app/`. Persona lấy theo `docs/database/test-dataset.md` §2, UUID `5eed0000-0000-4000-8000-0000000000NN`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| CORE-01 | `GET /api/v1/health` | DB và Redis thật trên VM đều ổn; AI service được mock trả 200 (không gọi mạng thật) | `200`; body đúng các key `database = "up"`, `redis = "up"`, `ai_service = "up"`, `checked_at` là ISO-8601 UTC hậu tố `Z`; không có key `success`/`status`; header `X-Request-ID` khớp regex `^req_[0-9a-f]{8}$` |
| CORE-02 | `GET /api/v1/health` | AI service được mock ném `httpx.ConnectError` (hoặc trả 500) | `200`; `ai_service = "degraded"`; `database = "up"`, `redis = "up"` |
| CORE-03 | Handler lỗi framework | `GET /api/v1/khong-ton-tai`; `POST /api/v1/health` | Lần lượt `404` với `error.code = "http_404"` và `405` với `error.code = "http_405"`; body chỉ có đúng một key `error` gồm `code`, `message`, `details == []`, `request_id` |
| CORE-04 | Middleware request ID | Gửi header `X-Request-ID: req_1a2b3c4d` tới route không tồn tại | Header response `X-Request-ID = "req_1a2b3c4d"`; `error.request_id = "req_1a2b3c4d"`. Không gửi header thì server tự sinh `req_<8 hex>`, và giá trị trong header trùng `error.request_id` |
| CORE-05 | Handler `RequestValidationError` | Route test có `limit: int = Query(20, ge=1, le=100)`, gọi với `?limit=101` | `422`; `error.code = "validation_error"`; `error.details[0].field = "limit"`; mỗi phần tử `details` có đủ `field`, `message`, `code` |
| CORE-06 | `AppException` và lớp con | Route test lần lượt `raise NotFoundError("user_not_found", "Người dùng không tồn tại")`, `raise ConflictError("email_already_exists", "Email đã được sử dụng")`, `raise BadRequestError()` | Lần lượt `404` `user_not_found`, `409` `email_already_exists`, `400` `bad_request`; `message` đúng chuỗi truyền vào; `details == []` |
| CORE-07 | Handler `Exception` | Route test `raise RuntimeError("SELECT secret FROM x")` (client tạo với `ASGITransport(raise_app_exceptions=False)`) | `500`; `error.code = "internal_error"`; message chung; body không chứa `RuntimeError`, `SELECT`, `Traceback` |
| CORE-08 | Handler `IntegrityError` (`uq_*`) | Route test dùng `Depends(get_db)` để `INSERT INTO auth.roles(code, name) VALUES ('admin','x')` rồi flush (trong transaction rollback) | `409`; `error.code = "conflict"`; body không lộ câu SQL hoặc tên bảng |
| CORE-09 | Handler `IntegrityError` (`ck_*`) | Như CORE-08 với `code = 'Bad Code'` (vi phạm `ck_roles_code_format`) | `422`; `error.code = "validation_error"` |
| CORE-10 | `Page[T]`, `encode_cursor`/`decode_cursor` | `decode_cursor(encode_cursor({"id": "5eed0000-0000-4000-8000-000000000003"}))`; serialize `Page[int](data=[], pagination=Pagination(next_cursor=None, has_more=False))` | Round-trip trả lại đúng dict; cursor là chuỗi base64 URL-safe; JSON của Page đúng `{"data": [], "pagination": {"next_cursor": null, "has_more": false}}`, không có key khác |
| CORE-11 | `decode_cursor` | Chuỗi hỏng `"!!!khong-phai-cursor"` | Ném `AppException` có `status_code = 422`, `code = "validation_error"`, `details[0].field = "cursor"`; qua route test thì response `422 validation_error` |
| CORE-12 | `app/models/enums.py` | Với từng enum ở doc 05 §2.3, so tập giá trị Python với `pg_enum` của kiểu DB tương ứng (vd `UserStatus` ↔ `auth.user_status`); riêng `RoleCode` so với `SELECT code FROM auth.roles` | Cả 28 enum khớp tuyệt đối (không thiếu, không thừa); `RoleCode` = {`admin`, `content_editor`, `user`} |
| CORE-13 | `config.Settings` | (a) `APP_ENV="production"` với `JWT_SECRET_KEY` mặc định; (b) `APP_ENV="production"` với `CORS_ORIGINS=["*"]`; (c) `CORS_ORIGINS='["http://localhost:8081"]'` ở development; (d) gọi `get_settings()` hai lần | (a), (b) khởi tạo ném lỗi validation; (c) `CORS_ORIGINS == ["http://localhost:8081"]`; (d) cùng một instance (`is`) |
| CORE-14 | `security.create_access_token` / `decode_access_token` | Tạo token cho demo (`…03`), `roles=["user"]`, một `device_id` UUID | Payload có đúng 7 claim `sub, roles, did, type, iat, exp, jti`; `type = "access"`; `exp - iat = JWT_ACCESS_TOKEN_EXPIRE_MINUTES*60`; `sub` là UUID dạng chuỗi; không có email hay tên trong payload |
| CORE-15 | `security.hash_token`, `generate_refresh_token`, `verify_password` | `hash_token("seed-refresh-demo-2")`; `generate_refresh_token()`; `verify_password("Demo@123", <password_hash của demo đọc từ DB>)` | Hash dài 64 ký tự hex và có tồn tại trong `auth.refresh_tokens.token_hash`; token sinh ra có `hash_token(raw) == hash` và `len(raw) >= 43`; `verify_password` đúng mật khẩu → `True`, `"Sai@1234"` → `False` |
| CORE-16 | `get_current_user` (route test `/_t/protected`) | Không gửi header `Authorization` | `401`; `error.code = "unauthorized"`; header `WWW-Authenticate: Bearer` |
| CORE-17 | `get_current_user` | Gửi lần lượt: token hết hạn (`exp` trong quá khứ, chữ ký đúng), token sai chữ ký, token có `type="refresh"`, chuỗi rác `abc.def` | Cả 4 ca: `401`, `error.code = "unauthorized"` |
| CORE-18 | `get_current_user` | Token hợp lệ của `disabled` (…13), `deleted` (…14), `pending` (…11) và một UUID không tồn tại | Cả 4 ca: `401`, `error.code = "unauthorized"` |
| CORE-19 | `get_current_user` + fixture `auth_headers` | `auth_headers("demo")` gọi `/_t/protected` (route trả `{"id": str(user.id)}`) | `200`; `id = "5eed0000-0000-4000-8000-000000000003"` |
| CORE-20 | `require_permission("exercise", "create")` (route test `/_t/needs-perm`) | `auth_headers("demo")` (role `user`); `auth_headers("trainer")` (role `content_editor` đã hết hạn) | Cả hai: `403`; `error.code = "permission_denied"` |
| CORE-21 | `require_permission("exercise", "create")` | `auth_headers("editor")`, `auth_headers("admin")`; gọi không token | editor và admin: `200`; không token: `401` `unauthorized` |
| CORE-22 | `permission_service.get_permissions` + Redis | Xoá key `perm:5eed0000-0000-4000-8000-000000000002` → gọi `get_permissions` cho editor → đọc Redis → xoá key khi teardown | Kết quả chứa `"exercise:create"`, không chứa `"workout:manage_own"`; Redis có key `perm:{user_id}` với `0 < TTL <= 300`; gọi lần 2 khi có cache cho cùng kết quả |
| CORE-23 | Middleware log JSON | Bắt log (`caplog`) khi gọi `/_t/protected` với `auth_headers("demo")` | Có đúng một bản ghi access-log parse được JSON, đủ key `timestamp, level, request_id, method, path, status, duration_ms, user_id`; `status = 200`; `user_id` = UUID demo; chuỗi access token và giá trị header `Authorization` không xuất hiện trong bất kỳ bản ghi log nào |
| CORE-24 | Fixture `db` (rollback) | Trong một test, `INSERT INTO auth.roles(code, name) VALUES ('tmp_core_test','x')` qua `db` rồi gọi route test đọc lại bằng `get_db`; sau đó mở kết nối độc lập từ engine mới để kiểm tra | Route test thấy bản ghi (cùng transaction với `db`); kết nối độc lập không thấy `tmp_core_test`. Sau test, `SELECT count(*) FROM auth.roles WHERE code='tmp_core_test'` = 0 |
| CORE-25 | Alembic baseline | Nạp `alembic.ini` bằng `alembic.config.Config` + `ScriptDirectory` (không kết nối hay stamp DB) | Có đúng một head = `0001_baseline`; `down_revision is None`; `upgrade()`/`downgrade()` không chứa `op.` gọi DDL; `env.py` có `include_schemas=True` và `target_metadata = Base.metadata` |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Đường dẫn health là `/api/v1/health`.** Căn cứ: `Claude_api_respone.md` §2 "Prefix luôn có `/api/v1`"; các tiền tố ở doc 05 §6.3 được hiểu là tương đối so với `/api/v1`, giống `/auth` trong doc 04 §4 ("Prefix chung `/api/v1`"). Bỏ endpoint `/` và `/health` ở root.
2. **Body của health** là resource trả thẳng `HealthResponse{database, redis, ai_service, checked_at}`. Giá trị: `database`/`redis` ∈ {`up`, `down`}, `ai_service` ∈ {`up`, `degraded`}. Không dùng key `status`, vì key này bị cấm làm envelope (`Claude_api_respone.md` §1.4). Timeout gọi AI service đặt trong settings (`AI_HEALTH_TIMEOUT_SECONDS = 2`). Test mock AI bằng `monkeypatch`/`httpx.MockTransport`, không dùng thư viện mới.
3. **Mọi lỗi 401 của core dùng `error.code = "unauthorized"`**. Đây là mã đã đăng ký ở §10 với nghĩa "Thiếu/sai/hết hạn token". Lý do: `token_expired`/`token_invalid` chưa đăng ký (CLAUDE.md §3.1). `UnauthorizedError` phải nhận tham số `code` để đổi sau mà không sửa nơi gọi.
4. **Tên lớp lỗi** theo hậu tố `*Error` của `Claude_api_respone.md` §8 (`NotFoundError`, `ConflictError`), đặt trong `app/core/exceptions.py` (CLAUDE.md §3.1). Chữ ký giữ đúng thứ tự `(code, message)` như ví dụ `raise NotFoundError("<resource>_not_found", "...")`. Không tạo `app/errors.py` hay `app/schemas.py`. Không dùng `HTTPException` trực tiếp.
5. **`X-Request-ID` tự sinh có dạng `req_<8 hex>`** theo `Claude_api_respone.md` §6, thay cho "UUID" ở doc 05 §7.5 (file API thắng về header).
6. **Cursor hỏng → `422 validation_error`**, `details[0].field = "cursor"`. Lý do: `bad_request` ở §4/§10 dành cho request sai cú pháp, còn cursor hỏng là giá trị query không hợp lệ.
7. **`IntegrityError`**: dịch theo tên constraint trong `orig` theo doc 05 §7.4, dùng mã chữ thường của §10: `uq_*` → 409 `conflict`; `ck_*` → 422 `validation_error`; `fk_*` hoặc không rõ → 409 `conflict`. Index duy nhất một phần `uq_users_email_alive` cũng là `uq_*`.
8. **`get_current_user`** đọc `auth.users` bằng `text()`, điều kiện `deleted_at IS NULL AND status = 'active'`. Từ chối khi `iat < password_changed_at` (doc 04 §3.1, §8.3). Trả về object nhẹ `CurrentUser(id: UUID, roles: list[str], device_id: UUID)` và gán `request.state.user_id` để middleware log. Không tạo model ORM cho schema `auth`, vì đó là phạm vi của `auth-users`.
9. **`permission_service.get_permissions`**: truy vấn `user_roles ⋈ role_permissions ⋈ permissions`, bỏ role có `expires_at <= now()`. Cache Redis `perm:{user_id}` (JSON list `resource:action`) với TTL `PERMISSION_CACHE_TTL_SECONDS = 300` (doc 04 §2.4). Có thêm `invalidate_permissions(user_id)` để module auth dùng khi gán hoặc thu hồi role.
10. **Fixture `auth_headers(persona)`** tạo access token trực tiếp bằng `create_access_token`, không gọi `/auth/login` vì endpoint này chưa có. Ánh xạ persona → UUID lấy theo test-dataset §2 (`admin`→01, `editor`→02, `demo`→03, `power`→04, `newbie`→08, `pending`→11, `locked`→12, `disabled`→13, `deleted`→14, `oauth`→15, `trainer`→16). `roles` đọc từ DB. `did` là một UUID cố định của test (`get_current_user` không kiểm tra thiết bị, theo doc 04 §8.3).
11. **Fixture `db`**: mở một connection, `BEGIN` transaction ngoài, tạo `AsyncSession(bind=conn, join_transaction_mode="create_savepoint")`, override `get_db` của app để `client` dùng chung session, rollback khi teardown. Không test nào được commit thật (doc 05 §8.2, §10). Fixture `client` dùng `httpx.AsyncClient(transport=ASGITransport(app=...))`. Bỏ fixture `event_loop` tự viết (đã lỗi thời ở `pytest-asyncio 0.24`); NÊN cấu hình `asyncio_mode = "auto"` và đăng ký marker `tc` trong `backend/pyproject.toml` hoặc `pytest.ini`.
12. **Test chạm Redis thật trên VM** chỉ được tạo key `perm:*` của persona seed và phải xoá trong teardown. Không `FLUSHDB`.
13. **Alembic**: chỉ tạo file và revision rỗng, không stamp DB dùng chung (xem mục 3).
14. Không cần thư viện mới: `redis==5.1.0` (`redis.asyncio`), `httpx`, `alembic`, `python-jose`, `passlib[bcrypt]` đều đã có trong `requirements.txt`. Log JSON viết bằng `logging.Formatter` tự định nghĩa, không thêm `python-json-logger`.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Cần đăng ký mã `service_unavailable` ở `Claude_api_respone.md` §10 (đề xuất status 503; đã có ở bảng §4 và CLAUDE.md §3.1 nhưng chưa có trong §10). Mã này dùng cho `GET /api/v1/health` khi DB hoặc Redis hỏng (doc 05 §7.6). Trong lúc chưa có trả lời: không viết TC cho nhánh 503; service health vẫn trả `"down"` cho thành phần lỗi nhưng chưa nâng lên lỗi 503.
- **Q2.** Cần đăng ký mã `token_expired` và `token_invalid` ở `Claude_api_respone.md` §10 (đề xuất status 401) để FE phân biệt "gọi `/auth/refresh`" với "về màn Login" (doc 04 §5, §7). Trong lúc chưa có trả lời, core dùng `unauthorized` (quyết định 3).
- **Q3.** Có cần thêm alias `GET /health` ở root (ngoài `/api/v1`) cho healthcheck của Docker/VM không? Nếu cần thì phải ghi ngoại lệ vào `Claude_api_respone.md` §11 trước.
- **Q4.** Hằng số `CORS_ORIGINS` cho môi trường VM/staging là gì? Hiện chỉ chốt danh sách lấy từ `.env`, còn `*` chỉ dùng ở development.
