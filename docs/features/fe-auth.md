---
module: fe-auth
branch: feat/add-auth-profile-screens
commit_scope: fe-auth
owner: member3
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE Auth & Cá nhân – đăng nhập, đăng ký, đăng xuất, tab Cá nhân

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module dựng phần tài khoản của app React Native (Expo). Module không thuộc chức năng đánh số nào của đề tài (`feature = null`), nhưng mọi module FE sau (`fe-exercise-wiki`, `fe-workout`, `fe-dashboard`, `fe-progress-gallery`) đều phụ thuộc nó (`modules.json` → `depends_on`). Riêng màn Mục tiêu phục vụ chức năng 3 (theo dõi cân nặng, mục tiêu).

Người dùng làm được các việc sau:
- Đăng nhập và đăng ký bằng email/mật khẩu. Đăng ký xong thì tự đăng nhập.
- Đăng xuất. Đăng xuất khỏi mọi thiết bị.
- Xem tab **Cá nhân** theo ảnh mẫu 13: thẻ tài khoản và các dòng `SettingsRow` Hồ sơ, Mục tiêu, Đơn vị đo, Thiết bị đăng nhập, Đổi mật khẩu, Đăng xuất.
- Sửa hồ sơ hiển thị, chọn hệ đơn vị, đổi mật khẩu.
- Xem, đặt và đóng mục tiêu cơ thể.
- Bật `AUTH_REQUIRED`: tab chỉ mở được sau khi đăng nhập.

Hiện trạng code (đã merge từ `fe-core`, PR #28; backend `auth-users` PR #17, `body-dashboard` PR #4):
- `src/screens/auth/LoginScreen.tsx` và `src/screens/profile/ProfileScreen.tsx` mới là màn **giữ chỗ**. `src/constants/features.ts` có `AUTH_REQUIRED = false`.
- Đã có sẵn (file core, chỉ dùng, KHÔNG sửa):
  - `src/services/api/client.ts`: `api`, gắn Bearer, refresh single-flight, kết thúc phiên khi gặp `token_invalid`/`token_reused`/`account_disabled`.
  - `src/services/api/errors.ts`: `getErrorCode`, `getFieldErrors`, `getErrorMessage`, `NETWORK_ERROR`.
  - `src/services/api/session-storage.ts`: `saveTokens`, `clearTokens`, `getRefreshToken`, `getDeviceId`, `getAccessToken`.
  - `src/styles/theme.ts`, `src/app/_layout.tsx`, `src/app/(tabs)/_layout.tsx`.
- Không phải core, dùng lại được: `src/store/session.ts` (`useSession`: `signIn`, `signOut`, `setUser`, `status`, `user`) và component chung trong `src/components/common/` (`Screen`, `ScreenHeader`, `SettingsRow`, `GradientButton`, `Chip`, `AppText`, `LoadingState`, `ErrorState`, `EmptyState`).
- **Chưa có** `TextField`, thư mục `src/utils/`, `src/types/`, `src/hooks/` (chỉ có `.gitkeep`).

## 2. Phạm vi

### 2.1. Màn hình (theo `frontend-standards.md` §8.3)

| Màn hình (file trong `src/screens/`) | Route (`src/app/`) | Ảnh mẫu (`docs/ui-refs/home-workout/`) | Endpoint backend (qua `api`, base `/api/v1`) |
|---|---|---|---|
| Đăng nhập `auth/LoginScreen.tsx` (thay màn giữ chỗ) | `(auth)/login.tsx` → `/login` (đã có) | không có ảnh riêng; nút theo `08-plan-detail.jpg` (`GradientButton`) | `POST /auth/login` (public) |
| Đăng ký `auth/RegisterScreen.tsx` (mới) | `(auth)/register.tsx` → `/register` (mới) | như trên | `POST /auth/register` (public), sau đó `POST /auth/login` |
| Tab Cá nhân `profile/ProfileScreen.tsx` (thay màn giữ chỗ) | `(tabs)/profile.tsx` → `/profile` (đã có) | `13-settings.jpg` | `GET /auth/me`, `POST /auth/logout` (đăng nhập) |
| Hồ sơ `profile/EditProfileScreen.tsx` | `account/edit-profile.tsx` → `/account/edit-profile` | `13-settings.jpg` (phong cách) | `GET /auth/me`, `PATCH /auth/me` (đăng nhập) |
| Đơn vị đo `profile/UnitSystemScreen.tsx` | `account/units.tsx` → `/account/units` | `13-settings.jpg`; Chip theo `02-home-body-focus.jpg` | `GET /auth/me`, `PATCH /auth/me` (đăng nhập) |
| Mục tiêu `profile/GoalsScreen.tsx` | `account/goals.tsx` → `/account/goals` | `13-settings.jpg`; thẻ danh sách theo `04-home-stretch-goals.jpg` | `GET /auth/me`, `GET /body/goals`, `PATCH /body/goals/{goal_id}` (`body_metric:manage_own`) |
| Đặt mục tiêu mới `profile/NewGoalScreen.tsx` | `account/new-goal.tsx` → `/account/new-goal` | Chip `02`; nút `08` | `GET /auth/me`, `GET /body/goal-types` (đăng nhập), `POST /body/goals` (`body_metric:manage_own`) |
| Thiết bị đăng nhập `profile/DevicesScreen.tsx` | `account/devices.tsx` → `/account/devices` | `13-settings.jpg` | `POST /auth/logout-all` (đăng nhập) |
| Đổi mật khẩu `profile/ChangePasswordScreen.tsx` | `account/change-password.tsx` → `/account/change-password` | nút `08` | `PATCH /auth/change-password` (đăng nhập) |

Route trong `src/app/` chỉ là file mỏng `export { default } from '@/screens/...'` (`frontend-standards.md` §2). Được thêm `src/app/account/_layout.tsx` (Stack, `headerShown: false`), chuyển về `/login` khi `AUTH_REQUIRED && status === 'signedOut'`, giống `(tabs)/_layout.tsx`. Mỗi màn trong `account/` có nút quay lại (`accessibilityLabel="Quay lại"`, gọi `router.back()`).

### 2.2. Luồng bắt buộc

- **Đăng nhập** (doc 04 §4.3, §7):
  - `email` được `trim()`. Kiểm tra phía client (mục 2.4) trước khi gọi API.
  - Body gửi đi: `{ email, password, device: { device_id: <getDeviceId() hoặc null>, platform: toDevicePlatform(Platform.OS), ...tuỳ chọn os_version, app_version } }`. Không gửi `push_token`.
  - Thành công thì gọi `useSession.getState().signIn({ access_token, refresh_token }, user, device_id)`, sau đó `router.replace('/')`.
  - Trong lúc chờ API, nút ở trạng thái `loading` để không gửi hai lần.
- **Đăng ký** (doc 04 §4.2): API không trả token.
  - Body: `{ email: trim, password, display_name: trim, full_name: trim hoặc null nếu trống }`. Không gửi ô "Nhập lại mật khẩu".
  - Thành công thì tự gọi `login` bằng cùng email/mật khẩu như luồng đăng nhập.
  - Tự đăng nhập thất bại thì `router.replace({ pathname: '/login', params: { notice: 'registered' } })`.
- **Đăng xuất** (doc 04 §7 ý 6):
  - Đọc `getRefreshToken()`. Có token thì gọi `logout(token)` và bỏ qua mọi lỗi của lời gọi này.
  - Sau đó luôn gọi `signOut()` (xoá access/refresh token, giữ `device_id`), `queryClient.clear()` (qua `useQueryClient()`), rồi `router.replace('/login')`.
- **Đổi mật khẩu** (doc 04 §4.7):
  - Thành công thì server đã thu hồi mọi refresh token, nên KHÔNG gọi `/auth/logout`.
  - Gọi `signOut()`, `queryClient.clear()`, rồi `router.replace({ pathname: '/login', params: { notice: 'password_changed' } })`.
- **Đăng xuất mọi thiết bị**:
  - Mở `Alert.alert('Đăng xuất khỏi mọi thiết bị?', <mô tả>, [{ text: 'Huỷ', style: 'cancel' }, { text: 'Đăng xuất tất cả', style: 'destructive', onPress }])`.
  - Xác nhận thì gọi `logoutAll()`. Thành công thì kết thúc phiên như luồng Đăng xuất (không gọi `/auth/logout`). Lỗi thì giữ phiên và hiện thông điệp.
- **Sửa hồ sơ**: chỉ gửi field đã đổi (`display_name` đã trim; `full_name` trống thì gửi `null`). Không đổi gì thì không gọi API.
  - Thành công: ghi response vào cache `['auth','me']` (`setQueryData`), gọi `setUser({ id, email, display_name, roles })` từ response, rồi `router.back()`.
- **Đơn vị đo**: bấm Chip khác giá trị hiện tại thì `updateMe({ unit_system })`. Chip được chọn luôn theo dữ liệu server (không cập nhật lạc quan). Thành công thì `setQueryData(['auth','me'])`.
- **Mục tiêu**:
  - Danh sách dùng `useInfiniteQuery` (key `['body','goals']`, `limit: 20`, `getNextPageParam = p => p.pagination.has_more ? p.pagination.next_cursor : undefined`). Tải trang sau khi `FlatList` gọi `onEndReached`.
  - Mục `active` có nút "Đánh dấu đã đạt" (`{status:'achieved'}`) và "Bỏ mục tiêu" (`{status:'abandoned'}`). Thành công hoặc gặp `goal_not_found` thì invalidate `['body','goals']`.
  - Đặt mục tiêu:
    - Cân nặng nhập theo `unit_system` (imperial nhập lb), đổi sang kg rồi làm tròn 2 chữ số thập phân (`numeric(5,2)`), kiểm tra trong khoảng 20–400 kg.
    - Ngày nhập `dd/mm/yyyy` rồi đổi sang `yyyy-mm-dd`.
    - Field trống thì không gửi key.
    - Thành công thì `invalidateQueries({ queryKey: ['body','goals'] })` và `router.back()`.
- **Permission** (doc 04 §7 ý 7): dòng "Mục tiêu" chỉ hiện khi `me.permissions` chứa `body_metric:manage_own`. Dòng "Đăng xuất" luôn hiện, kể cả khi `GET /auth/me` đang tải hoặc lỗi.
- `src/constants/features.ts`: `AUTH_REQUIRED = true`.

### 2.3. Service, kiểu, hook (tên cố định để test mock thống nhất)

| Hàm | File | Gọi | Trả về |
|---|---|---|---|
| `login(body)` | `src/services/auth.ts` | `api.post('/auth/login', body)` | `LoginResponse` |
| `register(body)` | `src/services/auth.ts` | `api.post('/auth/register', body)` | `RegisterResponse` |
| `logout(refreshToken)` | `src/services/auth.ts` | `api.post('/auth/logout', { refresh_token: refreshToken })` | `{ is_revoked: boolean }` |
| `logoutAll()` | `src/services/auth.ts` | `api.post('/auth/logout-all')` | `{ revoked_count: number }` |
| `getMe()` | `src/services/auth.ts` | `api.get('/auth/me')` | `Me` |
| `updateMe(body)` | `src/services/auth.ts` | `api.patch('/auth/me', body)` | `Me` |
| `changePassword(body)` | `src/services/auth.ts` | `api.patch('/auth/change-password', body)` | `Me` |
| `listGoals(params)` | `src/services/profile.ts` | `api.get('/body/goals', { params })`; `params` gồm `limit`, `cursor`, `status` | `Page<UserGoal>` |
| `listGoalTypes()` | `src/services/profile.ts` | `api.get('/body/goal-types')` | `Page<GoalType>` |
| `createGoal(body)` | `src/services/profile.ts` | `api.post('/body/goals', body)` | `UserGoal` |
| `updateGoal(goalId, body)` | `src/services/profile.ts` | `api.patch('/body/goals/' + goalId, body)` | `UserGoal` |

Mọi hàm trả `res.data`, không đọc `.data.data` (`Claude_api_respone.md` §1, §5).

Kiểu dữ liệu: snake_case, khớp `backend/app/schemas/auth.py` và `body.py`.
- UUID là `string`; ID danh mục (`goal_type.id`, `goal_type_id`) là `number`.
- `src/types/auth.ts`:
  - `DevicePlatform` = `'ios'`, `'android'` hoặc `'web'`; `UnitSystem` = `'metric'` hoặc `'imperial'`.
  - `LoginRequest`: `email`, `password`, `device`. `device` gồm `device_id` (string hoặc null), `platform`, và tuỳ chọn `device_name`, `os_version`, `app_version`.
  - `LoginResponse`: `access_token`, `refresh_token`, `token_type`, `expires_in`, `device_id`, `user { id, email, display_name, roles }`.
  - `RegisterRequest`, `RegisterResponse`: `id`, `email`, `display_name`, `full_name`, `roles`, `status`.
  - `Me`: `id`, `email`, `status`, `email_verified_at`, `display_name`, `full_name`, `avatar_media_id`, `locale`, `timezone`, `unit_system` (có thể null, coi như `metric`), `roles`, `permissions`.
  - `UpdateMeRequest`: tuỳ chọn `display_name`, `full_name`, `unit_system`.
  - `ChangePasswordRequest`: `current_password`, `new_password`.
- `src/types/profile.ts`:
  - `GoalType`: `id`, `code`, `name`, `description`.
  - `UserGoal`: `id`, `goal_type { id, code, name }`, `target_weight_kg`, `target_body_fat_pct`, `start_date`, `target_date`, `status` (`active`, `achieved`, `abandoned`), `closed_at`, `created_at`, `updated_at`.
  - `CreateGoalRequest`: `goal_type_id`, tuỳ chọn `target_weight_kg`, `target_date`.
  - `UpdateGoalRequest`: `status`.
- `src/types/page.ts` (file dùng chung mới): `Page<T>` = `{ data: T[]; pagination: { next_cursor; has_more } }`.

Hook:
- `src/hooks/auth/`: `useMe` (query key **`['auth','me']`**, dùng lại cho module khác cần `unit_system`/`permissions`), `useLogout`.
- `src/hooks/profile/`: `useGoals` (key `['body','goals']`), `useGoalTypes` (key `['body','goal-types']`).

Hàm thuần:
- `src/utils/validation.ts`:
  - `checkPasswordPolicy(pw)`: trả thông điệp lỗi, hoặc `null` nếu hợp lệ.
  - `isValidEmail(email)`: regex trùng `ck_users_email_format` `^[^@\s]+@[^@\s]+\.[^@\s]+$`, tối đa 254 ký tự.
  - `checkDisplayName(v)`: trả `{ value, error }`.
- `src/utils/format.ts`: `formatNumber(n, maxFractionDigits = 1)` theo vi-VN, `formatDate('yyyy-mm-dd')` ra `dd/mm/yyyy`, `parseDateVi('dd/mm/yyyy')` ra `yyyy-mm-dd` hoặc `null`, `parseDecimalVi(s)`, `formatRetryAfter(seconds)` ra `"<ceil(s/60)> phút"`.
- `src/utils/units.ts`: `kgToLb`, `lbToKg` (1 lb = 0,45359237 kg), `formatWeight(kg, unitSystem)`.
- `src/utils/device.ts`: `toDevicePlatform(os)` trả `ios`, `android`, các giá trị khác thành `web`.

Component dùng chung mới: `src/components/common/TextField.tsx`. Ô nhập có nhãn; `accessibilityLabel` = nhãn; thông điệp lỗi hiện ngay dưới ô; hỗ trợ `secureTextEntry`, `keyboardType`, `placeholder`.

### 2.4. Nhãn và thông điệp (test khẳng định đúng các chuỗi này)

Nhãn ô nhập (`accessibilityLabel`): "Email", "Mật khẩu", "Nhập lại mật khẩu", "Tên hiển thị", "Họ và tên", "Mật khẩu hiện tại", "Mật khẩu mới", "Nhập lại mật khẩu mới", "Cân nặng mục tiêu" (đơn vị kg/lb hiện cạnh ô), "Ngày đạt mục tiêu" (placeholder `dd/mm/yyyy`).

Nút và nhãn bấm được (`accessibilityLabel` = chữ trên nút):
- "Đăng nhập", "Đăng ký", "Chưa có tài khoản? Đăng ký", "Đã có tài khoản? Đăng nhập";
- "Lưu", "Đổi mật khẩu", "Đăng xuất khỏi mọi thiết bị", "Đặt mục tiêu mới", "Lưu mục tiêu", "Đánh dấu đã đạt", "Bỏ mục tiêu", "Thử lại", "Quay lại".

Dòng tab Cá nhân: "Hồ sơ", "Mục tiêu", "Đơn vị đo", "Thiết bị đăng nhập", "Đổi mật khẩu", "Đăng xuất".

Nhãn hiển thị:
- Đơn vị đo: `metric` → "Mét (kg, cm)", `imperial` → "Anh (lb, in)".
- Trạng thái mục tiêu: `active` → "Đang thực hiện", `achieved` → "Đã đạt", `abandoned` → "Đã bỏ".

| Ngữ cảnh | Điều kiện (rẽ nhánh theo `getErrorCode`, không so `message`) | Thông điệp |
|---|---|---|
| Đăng nhập | `invalid_credentials` (401) | Email hoặc mật khẩu không đúng |
| Đăng nhập | `account_disabled` (403) | Tài khoản đã bị vô hiệu hoá. Vui lòng liên hệ hỗ trợ. |
| Đăng nhập | `email_not_verified` (403) | Email chưa được xác thực. Vui lòng kiểm tra hộp thư. |
| Đăng nhập | `account_locked` (423), có `details[].code = "retry_after_seconds"` (số giây nằm ở `message`) | Tài khoản tạm khoá. Thử lại sau {formatRetryAfter(s)}. |
| Đăng nhập | `account_locked` (423), không có `retry_after_seconds` | Tài khoản đã bị khoá. Vui lòng liên hệ quản trị viên. |
| Đăng ký | `email_already_exists` (409), dưới ô Email | Email đã được sử dụng |
| Đổi mật khẩu | `invalid_credentials` (401), dưới ô Mật khẩu hiện tại | Mật khẩu hiện tại không đúng |
| Mục tiêu | `active_goal_already_exists` (409) | Bạn đang có một mục tiêu chưa hoàn thành. Hãy đóng mục tiêu cũ trước. |
| Mục tiêu | `goal_not_found` (404) | Mục tiêu không còn tồn tại |
| Mọi màn | `permission_denied` (403) | Bạn không có quyền thực hiện thao tác này |
| Mọi form | `validation_error` (422) | `details[].message` dưới ô có `field` tương ứng (`getFieldErrors`); field không có ô thì hiện `getErrorMessage` |
| Mọi màn | `network_error` (`NETWORK_ERROR` của `errors.ts`) và mã khác | `getErrorMessage(err)` (lỗi mạng: "Không kết nối được máy chủ") |
| Client | email rỗng hoặc sai định dạng | Email không hợp lệ |
| Client | mật khẩu rỗng (đăng nhập, mật khẩu hiện tại) | Vui lòng nhập mật khẩu |
| Client | mật khẩu mới không đạt doc 04 §6.1 | Mật khẩu cần 8–72 byte, có ít nhất 1 chữ cái và 1 chữ số |
| Client | nhập lại không khớp | Mật khẩu nhập lại không khớp |
| Client | tên hiển thị rỗng sau trim hoặc dài hơn 50 ký tự | Tên hiển thị cần 1–50 ký tự |
| Client | họ và tên dài hơn 100 ký tự | Họ và tên tối đa 100 ký tự |
| Client | chưa chọn loại mục tiêu | Vui lòng chọn loại mục tiêu |
| Client | cân nặng không phải số, hoặc ngoài 20–400 kg sau quy đổi | Cân nặng mục tiêu phải từ 20 đến 400 kg |
| Client | ngày sai định dạng hoặc không có thật | Ngày phải có dạng dd/mm/yyyy |
| Màn đăng nhập | `notice = "password_changed"` | Đã đổi mật khẩu. Vui lòng đăng nhập lại. |
| Màn đăng nhập | `notice = "registered"` | Đăng ký thành công. Vui lòng đăng nhập. |
| Mục tiêu rỗng | `data = []` | Chưa có mục tiêu |

### 2.5. File được thêm/sửa

- Thêm:
  - màn hình và component riêng trong `src/screens/auth/`, `src/screens/profile/`;
  - `src/services/auth.ts`, `src/services/profile.ts`;
  - `src/hooks/auth/*`, `src/hooks/profile/*`;
  - `src/types/auth.ts`, `src/types/profile.ts`, `src/types/page.ts`;
  - `src/utils/validation.ts`, `format.ts`, `units.ts`, `device.ts`;
  - `src/components/common/TextField.tsx`;
  - route `src/app/(auth)/register.tsx`, `src/app/account/*.tsx`;
  - test trong `__tests__/` (gợi ý `fe-auth-*.test.ts(x)`).
- Sửa:
  - `LoginScreen.tsx`, `ProfileScreen.tsx`;
  - `src/constants/features.ts` (`AUTH_REQUIRED = true`);
  - `src/components/common/index.ts`: chỉ thêm dòng export `TextField`;
  - `src/components/common/SettingsRow.tsx`: chỉ thêm `accessibilityLabel={label}` vào `Pressable`, không đổi props.

## 3. Ngoài phạm vi

- Danh sách thiết bị và đăng xuất từng thiết bị (`GET /auth/devices`, `DELETE /auth/devices/{device_id}`): backend chưa có (xem Q1).
- Quên mật khẩu, đặt lại mật khẩu, xác thực email (`/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email`): backend chưa có.
- Màn quản trị `/users/*` (danh sách, gán role, khoá/mở khoá): bản đồ màn hình §8.3 không có. Module không gọi `/users`.
- Sửa `locale`, `timezone`, ảnh đại diện (`avatar_media_id`); OAuth Apple/Facebook (OAuth Google làm ở nhánh riêng `feat/add-google-sign-in`), 2FA.
- Hồ sơ thể chất (`/body/profile`), lần đo (`/body/measurements`), BMI: thuộc `fe-dashboard`.
- `target_body_fat_pct` và sửa chỉ tiêu của mục tiêu đang `active` (PATCH `target_weight_kg`/`target_date`). Module chỉ tạo và đóng mục tiêu.
- Sửa file core: `src/services/api/*`, `src/styles/theme.ts`, `src/app/_layout.tsx`, `src/app/(tabs)/_layout.tsx`, `jest.config.js`, `jest.setup.ts`, `eslint.config.js`, `tsconfig.json`. Thêm thư viện (`package.json`, lockfile).
- Kiểm tra giao diện bằng ảnh: agent không nhìn thấy giao diện. Owner mở app trên điện thoại sau khi merge (`frontend-standards.md` §7).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/frontend-standards.md` (toàn bộ; đặc biệt §2, §3, §4, §6, §8.1–§8.3, §9).
- `docs/ui-refs/home-workout/README.md`; mở ảnh `13-settings.jpg`, `02-home-body-focus.jpg` (Chip), `08-plan-detail.jpg` (`GradientButton`), `04-home-stretch-goals.jpg` (thẻ danh sách).
- `docs/architecture/04-auth-strategy.md` §4.2–§4.7, §5, §6.1, §7. Mẫu interceptor §7 đã được thay bằng `client.ts` của `fe-core`, mã lỗi viết thường theo CLAUDE.md §3.1.
- `docs/architecture/Claude_api_respone.md` §1, §3, §5, §10, §10.1, §10.2.
- `AGENT_RESOURCES.md` §0, §3 (module này không dùng dữ liệu bài tập; không bịa số liệu tập luyện).
- `frontend/README.md`.
- Code: `src/services/api/client.ts`, `errors.ts`, `session-storage.ts`, `src/store/session.ts`, `src/components/common/*`, `jest.setup.ts`, `__tests__/api-client.test.ts`, `__tests__/session-store.test.ts`, `__tests__/home-screen.test.tsx` (mẫu mock service + QueryClient).
- Schema backend thật: `backend/app/schemas/auth.py`, `backend/app/api/v1/endpoints/auth.py`, `backend/app/schemas/body.py` (`GoalTypeResponse`, `UserGoalResponse`, `CreateUserGoalRequest`, `UpdateUserGoalRequest`), `backend/app/api/v1/endpoints/body.py`.
- `backend/app/services/auth_service.py`: shape `details` của `account_locked`.
- Dữ liệu giả lấy theo seed: `docs/database/test-dataset.md` §2 (persona demo, editor, other, newbie) và `database/postgresql/seeds/02_reference.sql` (5 loại mục tiêu).

**Giao diện** (agent mở ảnh để đối chiếu; không viết TC kiểu "giống ảnh"):
- Đăng nhập/Đăng ký:
  - `ScreenHeader` ("Đăng nhập"/"Đăng ký", tự viết hoa theo `display`).
  - `TextField` nền `surfaceMuted`, bo `pill`, cao `sizes.button`; nhãn variant `label` phía trên; lỗi màu `flame` variant `meta` phía dưới.
  - `GradientButton` rộng hết màn; link màu `link`.
  - Không dùng logo hay tên app mẫu.
- Tab Cá nhân (ảnh 13):
  - `ScreenHeader` "Cá nhân", không truyền `streakDays`.
  - Thẻ tài khoản thay khối "Sao lưu & Khôi phục": icon người trong ô tròn `primarySoft`, tên variant `title`, email variant `meta` màu `textMuted`. Bỏ nút Premium.
  - Các `SettingsRow` nằm trong thẻ `surface` bo `card`. `sublabel` của "Đơn vị đo" màu `link` (như "Mặc định" trong ảnh).
  - Icon Ionicons: `person`, `flag`, `speedometer`, `phone-portrait`, `key`, `log-out`.
  - Màu ô icon chỉ lấy từ theme: `primary`, `accentOrange` (Mục tiêu), `flame` (Đăng xuất).
  - Thay mã màu viết cứng `#7B4DFF` của dòng dev bằng token theme.
- Mục tiêu:
  - Thẻ `surface` bo `card`: tên loại variant `itemTitle`, dòng `meta` "66 kg • 01/03/2027", nhãn trạng thái dạng viên thuốc.
  - Nút đóng mục tiêu chỉ có ở mục `active`.
  - `GradientButton` "Đặt mục tiêu mới".
- Đơn vị đo và Đặt mục tiêu: `Chip` (đang chọn thì nền `primarySoft`, viền `primary`).
- Có chế độ tối qua `useTheme()`. Phần tử bấm được cao ≥ 44 pt.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test jest có ID ở đầu tên (`it('FEAUTH-01 …')`) và mọi test đó pass.

Quy ước chung:
- Không gọi backend thật. Các test sau đều dùng `jest.mock` cho `@/services/auth` và `@/services/profile`: tầng màn hình, cùng các ca lỗi API của dòng đăng ký và đổi mật khẩu. Riêng FEAUTH-03 kiểm tầng service bằng `jest.spyOn(api, ...)`.
- `jest.mock('expo-router', ...)` cung cấp `router.push`, `router.replace`, `router.back` (`jest.fn`), `useLocalSearchParams` (mặc định `{}`), `Redirect`. Màn hình import `router` và `useLocalSearchParams` từ `expo-router`.
- Mỗi test bọc trong `QueryClientProvider` với `new QueryClient({ defaultOptions: { queries: { retry: false } } })`.
- Mỗi test reset `useSession.setState({ status: 'signedOut', user: null })` (hoặc `signedIn` khi cần). SecureStore là Map giả trong `jest.setup.ts`, tự xoá trước mỗi test.
- Lỗi API giả là `AxiosError` có `response = { status, data: { error: { code, message, details, request_id } } }`. Lỗi mạng là `AxiosError` không có `response`.
- Bấm nút qua `getByLabelText(<nhãn>)` hoặc `getByRole('button', { name })`, vì tiêu đề màn có thể trùng chữ với nút.
- Dữ liệu giả theo seed:
  - **demo**: `id "5eed0000-0000-4000-8000-000000000003"`, `email "demo@smartworkout.local"`, `display_name "An"`, `full_name "Nguyễn Văn An"`, `unit_system "metric"`, `roles ["user"]`, `permissions` có `body_metric:manage_own`.
  - **editor**: `roles ["content_editor"]`, `permissions` không có `body_metric:manage_own`.
  - **other**: `display_name "Phương"`, `unit_system "imperial"`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FEAUTH-01 | `src/utils/validation.ts` | `checkPasswordPolicy` với: `"Demo@123"`, `"Abcdefg1"` (8 byte), `"a1"+"b".repeat(70)` (72 byte), `"Aa1"+"é".repeat(34)` (71 byte); `"Abcdef1"` (7 byte), `"a1"+"b".repeat(71)` (73 byte), `"Aa1"+"é".repeat(35)` (38 ký tự, 73 byte), `"abcdefgh"`, `"12345678"`. `isValidEmail` với: `"demo@smartworkout.local"`, `"khong-phai-email"`, `"a@b"`, `"a b@c.d"`, email 255 ký tự. `checkDisplayName` với: `"   "`, `" An "`, 50 ký tự, 51 ký tự | 4 mật khẩu đầu trả `null`. 5 mật khẩu sau trả đúng "Mật khẩu cần 8–72 byte, có ít nhất 1 chữ cái và 1 chữ số". `isValidEmail` chỉ ca đầu `true`. `checkDisplayName(" An ")` trả `{ value: "An", error: null }`; 50 ký tự có `error: null`; `"   "` và 51 ký tự có `error = "Tên hiển thị cần 1–50 ký tự"` |
| FEAUTH-02 | `src/utils/format.ts`, `units.ts`, `device.ts` | `formatNumber(1234.5)`, `formatNumber(66)`; `kgToLb(66)`, `lbToKg(154)`; `formatWeight(66,"metric")`, `formatWeight(70.5,"metric")`, `formatWeight(66,"imperial")`, `formatWeight(66,null)`; `formatDate("2027-03-01")`; `parseDateVi("01/03/2027")`, `parseDateVi("29/02/2028")`, `parseDateVi("30/02/2027")`, `parseDateVi("1/3/27")`; `parseDecimalVi("70,5")`, `parseDecimalVi("70.5")`, `parseDecimalVi("abc")`, `parseDecimalVi("")`; `formatRetryAfter(840)`, `formatRetryAfter(1)`, `formatRetryAfter(61)`; `toDevicePlatform("ios")`, `("android")`, `("web")`, `("windows")` | Lần lượt: `"1.234,5"`, `"66"`; `toBeCloseTo(145.505, 3)`, `toBeCloseTo(69.853, 3)`; `"66 kg"`, `"70,5 kg"`, `"145,5 lb"`, `"66 kg"`; `"01/03/2027"` (không lệch ngày theo múi giờ); `"2027-03-01"`, `"2028-02-29"`, `null`, `null`; `70.5`, `70.5`, `null`, `null`; `"14 phút"`, `"1 phút"`, `"2 phút"`; `"ios"`, `"android"`, `"web"`, `"web"` |
| FEAUTH-03 | `src/services/auth.ts`, `src/services/profile.ts` | `jest.spyOn(api, "get")`, `"post"`, `"patch"` (`api` từ `@/services/api/client`) trả `{ data: X }`; gọi lần lượt 11 hàm ở bảng 2.3 | Mỗi hàm gọi đúng method, URL và body/params như bảng 2.3, ví dụ: `logout("r-1")` gọi `api.post("/auth/logout", { refresh_token: "r-1" })`; `listGoals({ limit: 20, cursor: "c-2" })` gọi `api.get("/body/goals", { params: { limit: 20, cursor: "c-2" } })`; `updateGoal("g-1", { status: "achieved" })` gọi `api.patch("/body/goals/g-1", { status: "achieved" })`. Mỗi hàm trả đúng `X` (không `.data.data`) |
| FEAUTH-04 | Đăng nhập thành công (`LoginScreen`) | Ghi `device_id = "dev-9"` vào SecureStore giả. Nhập Email `"  demo@smartworkout.local "`, Mật khẩu `"Demo@123"`. Bấm "Đăng nhập" 2 lần khi `login` còn đang chờ. `login` resolve `{ access_token: "acc-1", refresh_token: "ref-1", token_type: "bearer", expires_in: 1800, device_id: "c1a7f1e0-2b53-4d57-9d2c-8d0d3a8f2a10", user: { id: "5eed…0003", email: "demo@smartworkout.local", display_name: "An", roles: ["user"] } }`. Lặp lại khi SecureStore chưa có `device_id` | `login` gọi đúng 1 lần với `{ email: "demo@smartworkout.local", password: "Demo@123", device: objectContaining({ device_id: "dev-9", platform: toDevicePlatform(Platform.OS) }) }`. Ca chưa có thiết bị: `device_id: null`. Sau đó SecureStore có `access_token "acc-1"`, `refresh_token "ref-1"`, `device_id "c1a7f1e0-…2a10"`. `useSession.getState()` có `status "signedIn"` và `user` đúng bằng `user` của response. `router.replace("/")` được gọi 1 lần |
| FEAUTH-05 | Đăng nhập: kiểm tra phía client, điều hướng, thông báo | (a) bấm "Đăng nhập" khi hai ô rỗng; (b) Email `"khong-phai-email"`, Mật khẩu `"Demo@123"`; (c) bấm "Chưa có tài khoản? Đăng ký"; (d) `useLocalSearchParams` trả `{ notice: "password_changed" }`; (e) trả `{ notice: "registered" }` | (a) hiện "Email không hợp lệ" và "Vui lòng nhập mật khẩu"; `login` không được gọi. (b) hiện "Email không hợp lệ"; `login` không được gọi. (c) `router.push("/register")`. (d) hiện "Đã đổi mật khẩu. Vui lòng đăng nhập lại." (e) hiện "Đăng ký thành công. Vui lòng đăng nhập." |
| FEAUTH-06 | Đăng nhập: lỗi API theo `error.code` | `login` reject lần lượt: 401 `invalid_credentials`; 403 `account_disabled`; 403 `email_not_verified`; 423 `account_locked` với `details=[{ field: null, code: "retry_after_seconds", message: "840" }]`; 423 `account_locked` với `details=[]`; 422 `validation_error` với `details=[{ field: "email", message: "Email sai", code: "value_error" }]`; lỗi mạng | Hiện lần lượt: "Email hoặc mật khẩu không đúng"; "Tài khoản đã bị vô hiệu hoá. Vui lòng liên hệ hỗ trợ."; "Email chưa được xác thực. Vui lòng kiểm tra hộp thư."; "Tài khoản tạm khoá. Thử lại sau 14 phút."; "Tài khoản đã bị khoá. Vui lòng liên hệ quản trị viên."; "Email sai" (ngay dưới ô Email); "Không kết nối được máy chủ". Mọi ca: session vẫn `signedOut`, SecureStore không có `access_token`, `router.replace` không được gọi, nút "Đăng nhập" bấm lại được (lần bấm sau gọi lại `login`) |
| FEAUTH-07 | Đăng ký thành công (`RegisterScreen`) | (a) Email `"moi.user@example.com"`, Tên hiển thị `" Mới "`, Họ và tên `"Người Mới"`, Mật khẩu và Nhập lại mật khẩu `"Moi@12345"`; bấm "Đăng ký". `register` resolve `{ id: "…", email: "moi.user@example.com", display_name: "Mới", full_name: "Người Mới", roles: ["user"], status: "active" }`; `login` resolve token như FEAUTH-04. (b) như (a) nhưng Họ và tên trống. (c) như (a) nhưng `login` reject 403 `email_not_verified` | (a) `register` gọi đúng 1 lần với đúng `{ email: "moi.user@example.com", password: "Moi@12345", display_name: "Mới", full_name: "Người Mới" }` (không có key của ô nhập lại). Sau đó `login` gọi với `email`, `password` giống hệt và có `device`; session `signedIn`; `router.replace("/")`. (b) body có `full_name: null`. (c) session vẫn `signedOut`; `router.replace({ pathname: "/login", params: { notice: "registered" } })` |
| FEAUTH-08 | Đăng ký: lỗi | Client: Mật khẩu `"abcdefgh"`; Nhập lại `"Moi@12346"` (khác Mật khẩu); Tên hiển thị `"   "`; Email `"khong-phai-email"`. Server: `register` reject 409 `email_already_exists`; 422 `validation_error` với `details=[{ field: "password", message: "Mật khẩu phải có ít nhất 1 chữ số", code: "value_error" }]`; lỗi mạng | Client: dưới từng ô hiện đúng thông điệp ở bảng 2.4 ("Mật khẩu cần 8–72 byte, có ít nhất 1 chữ cái và 1 chữ số", "Mật khẩu nhập lại không khớp", "Tên hiển thị cần 1–50 ký tự", "Email không hợp lệ"); `register` không được gọi. Server: "Email đã được sử dụng" dưới ô Email; "Mật khẩu phải có ít nhất 1 chữ số" dưới ô Mật khẩu; "Không kết nối được máy chủ". Mọi ca: `login` và `router.replace` không được gọi |
| FEAUTH-09 | Tab Cá nhân: trạng thái và dữ liệu (`ProfileScreen`) | `getMe`: (a) promise không bao giờ resolve; (b) lần 1 reject lỗi mạng, lần 2 trả demo; bấm "Thử lại"; (c) trả other | (a) có `getByLabelText("Đang tải...")`; dòng "Đăng xuất" vẫn hiện. (b) hiện "Không kết nối được máy chủ" và nút "Thử lại"; dòng "Đăng xuất" vẫn hiện. Sau khi bấm "Thử lại": hiện "An", "demo@smartworkout.local", đủ 6 dòng "Hồ sơ", "Mục tiêu", "Đơn vị đo", "Thiết bị đăng nhập", "Đổi mật khẩu", "Đăng xuất", có dòng phụ "Mét (kg, cm)"; `getMe` được gọi 2 lần. (c) hiện "Phương" và dòng phụ "Anh (lb, in)" |
| FEAUTH-10 | Tab Cá nhân: permission và điều hướng | `getMe` trả demo; bấm lần lượt "Hồ sơ", "Mục tiêu", "Đơn vị đo", "Thiết bị đăng nhập", "Đổi mật khẩu". Render lại với `getMe` trả editor | `router.push` lần lượt với `"/account/edit-profile"`, `"/account/goals"`, `"/account/units"`, `"/account/devices"`, `"/account/change-password"`. Với editor: `queryByText("Mục tiêu")` là `null` (doc 04 §7 ý 7); 5 dòng còn lại vẫn hiện |
| FEAUTH-11 | Đăng xuất (tab Cá nhân) | Trước mỗi ca: `getMe` trả demo, session `signedIn`, cache `["auth","me"]` đã có dữ liệu. (a) `saveTokens({ access_token: "a", refresh_token: "r-1" }, "dev-9")`, `logout` resolve `{ is_revoked: true }`; (b) như (a) nhưng `logout` reject lỗi mạng; (c) SecureStore chỉ có `device_id "dev-9"`. Bấm "Đăng xuất" | (a), (b): `logout` gọi đúng 1 lần với `"r-1"`. (c): `logout` không được gọi. Mọi ca: SecureStore `access_token` và `refresh_token` là `null`, `device_id` vẫn là `"dev-9"`; session `status "signedOut"`, `user null`; `queryClient.getQueryData(["auth","me"])` là `undefined`; `router.replace("/login")` |
| FEAUTH-12 | Sửa hồ sơ thành công (`EditProfileScreen`) | `getMe` trả demo. (a) Sửa Tên hiển thị thành `"An Nguyễn"`, xoá trống Họ và tên, bấm "Lưu"; `updateMe` trả me với `display_name "An Nguyễn"`, `full_name null`. (b) Không sửa gì, bấm "Lưu" | Ô "Tên hiển thị" điền sẵn "An", ô "Họ và tên" điền sẵn "Nguyễn Văn An". (a) `updateMe` gọi đúng 1 lần với đúng `{ display_name: "An Nguyễn", full_name: null }`. Sau đó `queryClient.getQueryData(["auth","me"]).display_name` là `"An Nguyễn"`; `useSession.getState().user` bằng `{ id: "5eed…0003", email: "demo@smartworkout.local", display_name: "An Nguyễn", roles: ["user"] }`; `router.back()` được gọi. (b) `updateMe` không được gọi; `router.back()` được gọi |
| FEAUTH-13 | Sửa hồ sơ: lỗi | `getMe` trả demo. Lần lượt: Tên hiển thị `"   "`; Tên hiển thị 51 ký tự; Họ và tên 101 ký tự; `updateMe` reject 422 `validation_error` với `details=[{ field: "display_name", message: "Tên không hợp lệ", code: "value_error" }]`; `updateMe` reject lỗi mạng | 3 ca client: dưới ô tương ứng hiện thông điệp ở bảng 2.4; `updateMe` không được gọi. Ca 422: "Tên không hợp lệ" dưới ô Tên hiển thị. Ca lỗi mạng: "Không kết nối được máy chủ". Mọi ca: `router.back` không được gọi; cache `["auth","me"]` vẫn có `display_name "An"` |
| FEAUTH-14 | Đơn vị đo (`UnitSystemScreen`) | `getMe` trả demo (`metric`). (a) Bấm Chip "Anh (lb, in)"; `updateMe` trả me có `unit_system "imperial"`. (b) Bấm Chip "Mét (kg, cm)" (đang chọn). (c) Bấm "Anh (lb, in)", `updateMe` reject 422 `validation_error` có `message "Dữ liệu gửi lên không hợp lệ"` | Ban đầu Chip "Mét (kg, cm)" có `accessibilityState.selected = true`. (a) `updateMe` gọi với đúng `{ unit_system: "imperial" }`; sau đó Chip "Anh (lb, in)" có `selected = true` và cache `["auth","me"].unit_system` là `"imperial"`. (b) `updateMe` không được gọi. (c) hiện "Dữ liệu gửi lên không hợp lệ"; Chip "Mét (kg, cm)" vẫn được chọn; cache vẫn là `"metric"` |
| FEAUTH-15 | Đổi mật khẩu thành công (`ChangePasswordScreen`) | `saveTokens({ access_token: "a", refresh_token: "r-1" }, "dev-9")`, session `signedIn`, cache `["auth","me"]` có dữ liệu. Nhập Mật khẩu hiện tại `"Demo@123"`, Mật khẩu mới và Nhập lại mật khẩu mới `"Moi@12345"`; bấm "Đổi mật khẩu"; `changePassword` resolve me | `changePassword` gọi đúng 1 lần với `{ current_password: "Demo@123", new_password: "Moi@12345" }`. `logout` KHÔNG được gọi. SecureStore `access_token` và `refresh_token` là `null`, `device_id` vẫn là `"dev-9"`; session `signedOut`; cache `["auth","me"]` là `undefined`; `router.replace({ pathname: "/login", params: { notice: "password_changed" } })` |
| FEAUTH-16 | Đổi mật khẩu: lỗi | Session `signedIn`, SecureStore có `access_token "a"`. Client: Mật khẩu hiện tại rỗng; Mật khẩu mới `"abcdefgh"`; Nhập lại khác Mật khẩu mới. Server: `changePassword` reject 401 `invalid_credentials`; 422 `validation_error` với `details=[{ field: "new_password", message: "Mật khẩu phải có ít nhất 1 chữ số", code: "value_error" }]` | Client: "Vui lòng nhập mật khẩu" dưới ô Mật khẩu hiện tại; "Mật khẩu cần 8–72 byte, có ít nhất 1 chữ cái và 1 chữ số" dưới ô Mật khẩu mới; "Mật khẩu nhập lại không khớp"; `changePassword` không được gọi. 401: "Mật khẩu hiện tại không đúng" dưới ô Mật khẩu hiện tại. 422: "Mật khẩu phải có ít nhất 1 chữ số" dưới ô Mật khẩu mới. Mọi ca: SecureStore vẫn có `access_token "a"`, session vẫn `signedIn`, `router.replace` không được gọi |
| FEAUTH-17 | Thiết bị đăng nhập: đăng xuất mọi thiết bị (`DevicesScreen`) | `saveTokens({ access_token: "a", refresh_token: "r-1" }, "dev-9")`, session `signedIn`, `jest.spyOn(Alert, "alert")`. Bấm "Đăng xuất khỏi mọi thiết bị". (a) Gọi `onPress` của nút "Huỷ" (nếu có). (b) Gọi `onPress` của nút "Đăng xuất tất cả"; `logoutAll` resolve `{ revoked_count: 2 }`. (c) Như (b) nhưng `logoutAll` reject lỗi mạng | `Alert.alert` được gọi với tiêu đề "Đăng xuất khỏi mọi thiết bị?" và mảng nút có text "Huỷ" và "Đăng xuất tất cả". (a) `logoutAll` không được gọi. (b) `logoutAll` gọi 1 lần; `logout` không được gọi; access/refresh token bị xoá, `device_id` giữ nguyên; session `signedOut`; cache `["auth","me"]` là `undefined`; `router.replace("/login")`. (c) hiện "Không kết nối được máy chủ"; session vẫn `signedIn`; SecureStore vẫn có `access_token "a"` |
| FEAUTH-18 | Mục tiêu: 4 trạng thái (`GoalsScreen`) | `getMe` trả demo. `listGoals`: (a) không bao giờ resolve; (b) lần 1 reject lỗi mạng, lần 2 trả 1 mục tiêu `active`; bấm "Thử lại"; (c) reject 403 `permission_denied`; (d) trả `{ data: [], pagination: { next_cursor: null, has_more: false } }` | (a) có `getByLabelText("Đang tải...")`. (b) hiện "Không kết nối được máy chủ" và "Thử lại"; sau khi bấm thì hiện mục tiêu, `listGoals` được gọi 2 lần. (c) hiện "Bạn không có quyền thực hiện thao tác này". (d) hiện "Chưa có mục tiêu". Ở (b) sau khi tải xong và ở (d): có nút "Đặt mục tiêu mới"; bấm thì `router.push("/account/new-goal")` |
| FEAUTH-19 | Mục tiêu: dữ liệu, đơn vị, phân trang | `listGoals` trang 1: `g-1` (`goal_type { id: 1, code: "lose_fat", name: "Giảm mỡ" }`, `target_weight_kg 66`, `target_date "2027-03-01"`, `status "active"`) và `g-2` (`{ id: 2, code: "gain_muscle", name: "Tăng cơ" }`, `70.5`, `target_date null`, `"achieved"`), `pagination { next_cursor: "c-2", has_more: true }`. Trang 2: `g-3` (`{ id: 5, code: "maintain", name: "Duy trì" }`, `target_weight_kg null`, `"abandoned"`), `has_more false`. Gọi `onEndReached` của danh sách 2 lần. Lặp lại với `getMe` trả other (`imperial`) | metric: hiện "Giảm mỡ", "66 kg", "01/03/2027", "Đang thực hiện"; "Tăng cơ", "70,5 kg", "Đã đạt". Lần gọi 1 có `limit: 20` và không có `cursor` (hoặc `cursor` là `undefined`); lần gọi 2 có `cursor: "c-2"`; sau đó hiện "Duy trì", "Đã bỏ"; không có lần gọi thứ 3. imperial: hiện "145,5 lb", không có "66 kg". Chỉ `g-1` có nút "Đánh dấu đã đạt" và "Bỏ mục tiêu" (đúng 1 nút mỗi loại trên màn) |
| FEAUTH-20 | Đặt mục tiêu mới thành công (`NewGoalScreen`) | `listGoalTypes` trả 5 loại theo seed `02_reference.sql`: id 1 "Giảm mỡ", 2 "Tăng cơ", 3 "Tái cấu trúc cơ thể", 4 "Tăng sức mạnh", 5 "Duy trì". (a) me `metric`: chọn Chip "Tăng cơ", Cân nặng mục tiêu `"70,5"`, Ngày đạt mục tiêu `"01/03/2027"`, bấm "Lưu mục tiêu". (b) me `imperial`: chọn "Tăng cơ", Cân nặng `"154"`. (c) me `metric`: chỉ chọn "Duy trì". `createGoal` resolve một `UserGoal` | Hiện đủ 5 Chip. `createGoal` được gọi với đúng: (a) `{ goal_type_id: 2, target_weight_kg: 70.5, target_date: "2027-03-01" }`; (b) `{ goal_type_id: 2, target_weight_kg: 69.85 }`; (c) `{ goal_type_id: 5 }` (field trống không gửi key). Sau khi thành công: `invalidateQueries` được gọi với `queryKey ["body","goals"]` (spy trên QueryClient của test); `router.back()` được gọi |
| FEAUTH-21 | Đặt mục tiêu: lỗi | me `metric`, `listGoalTypes` trả 5 loại. Client: bấm "Lưu mục tiêu" khi chưa chọn loại; Cân nặng `"15"`; Cân nặng `"abc"`; Ngày `"30/02/2027"`. Server: `createGoal` reject 409 `active_goal_already_exists`; 422 `validation_error` với `details=[{ field: "target_date", message: "target_date phải sau start_date", code: "invalid_reference" }]`. Riêng: `listGoalTypes` lần 1 reject lỗi mạng, lần 2 trả 5 loại | Client: "Vui lòng chọn loại mục tiêu"; "Cân nặng mục tiêu phải từ 20 đến 400 kg" (cả `"15"` và `"abc"`); "Ngày phải có dạng dd/mm/yyyy"; `createGoal` không được gọi. 409: "Bạn đang có một mục tiêu chưa hoàn thành. Hãy đóng mục tiêu cũ trước." 422: "target_date phải sau start_date" dưới ô Ngày đạt mục tiêu. `listGoalTypes` lỗi: hiện "Không kết nối được máy chủ" và "Thử lại"; bấm thì hiện 5 Chip. Mọi ca lỗi: `router.back` không được gọi |
| FEAUTH-22 | Đóng mục tiêu (`GoalsScreen`) | `getMe` trả demo; `listGoals` lần đầu trả `g-1` (`active`) và `g-2` (`achieved`), `has_more false`. (a) Bấm "Đánh dấu đã đạt"; `updateGoal` resolve `g-1` có `status "achieved"`; lần tải lại `listGoals` trả `g-1` `achieved`. (b) Bấm "Bỏ mục tiêu". (c) `updateGoal` reject 404 `goal_not_found` | (a) `updateGoal` gọi với `("g-1", { status: "achieved" })`; `listGoals` được gọi lại; sau đó không còn nút "Đánh dấu đã đạt". (b) `updateGoal` gọi với `("g-1", { status: "abandoned" })`. (c) hiện "Mục tiêu không còn tồn tại" và `listGoals` được gọi lại |
| FEAUTH-23 | Bắt buộc đăng nhập | Import `AUTH_REQUIRED` từ `@/constants/features` | `AUTH_REQUIRED === true` |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Không gọi `/auth/devices`.** Backend chưa có route này (`backend/app/api/v1/endpoints/auth.py`; spec `auth-users` Q3 để ngoài phạm vi). `frontend-standards.md` §3: chỉ gọi endpoint có trong Swagger, thiếu thì hỏi. Vì vậy màn "Thiết bị đăng nhập" chỉ có "Đăng xuất khỏi mọi thiết bị" (`POST /auth/logout-all`), còn danh sách thiết bị chờ Q1. Bảng §8.3 có ghi `/auth/devices`, phần đó chưa làm được.
2. **Không gọi `/users`.** Route này có trong danh mục module, nhưng §8.3 không có màn quản trị. `Location: /api/v1/users/{id}` của register không được dùng ở FE.
3. **Được gọi `GET /body/goal-types`** (chỉ đọc, đăng nhập) để chọn loại mục tiêu. Đây là endpoint có sẵn trong `endpoints/body.py`, cùng tiền tố `/body`. KHÔNG viết cứng id danh mục.
4. **Đăng ký xong thì tự đăng nhập.** Doc 04 §4.2: register không trả token, nhánh dev `REQUIRE_EMAIL_VERIFICATION=false` cho `status='active'`. Tự đăng nhập lỗi (ví dụ production yêu cầu xác thực email) thì về màn đăng nhập với `notice=registered`.
5. **Đăng xuất theo doc 04 §7 ý 6**: gọi `/auth/logout`, bỏ qua lỗi, luôn xoá token qua `signOut()` (giữ `device_id`, đúng `session-storage.ts`), xoá cache React Query.
   - **Đổi mật khẩu** (doc 04 §4.7) và **đăng xuất mọi thiết bị** đều đã thu hồi refresh token ở server, nên chỉ xoá phiên local và không gọi `/auth/logout`.
6. **Mã lỗi** chỉ dùng mã đã đăng ký ở `Claude_api_respone.md` §10, §10.1, §10.2: `invalid_credentials`, `account_disabled`, `email_not_verified`, `account_locked`, `email_already_exists`, `validation_error`, `permission_denied`, `active_goal_already_exists`, `goal_not_found`.
   - `token_expired`, `token_invalid`, `token_reused` do `client.ts` (core) xử lý; màn hình không tự xử lý.
   - `network_error` là hằng nội bộ `NETWORK_ERROR` của `errors.ts`, không phải mã của backend.
   - Rẽ nhánh theo `getErrorCode`, KHÔNG so `message` (`frontend-standards.md` §3).
7. **`account_locked`**: `auth_service.py` trả `details=[{ field: null, code: "retry_after_seconds", message: "<giây>" }]` khi khoá tạm do brute-force, và `details=[]` khi admin khoá. FE hiện số phút làm tròn lên, hoặc thông điệp liên hệ quản trị viên.
8. **`email_not_verified`**: doc 04 §5 yêu cầu chuyển sang màn xác thực email, nhưng backend chưa có `/auth/verify-email`. Tạm thời chỉ hiện thông điệp (Q2).
9. **Chính sách mật khẩu phía client** sao chép doc 04 §6.1 (8–72 byte UTF-8, có chữ cái và chữ số) để báo lỗi sớm. Server vẫn là nguồn quyết định (422 `validation_error`, `details[].field` là `password`/`new_password`). Không lưu mật khẩu ở máy, không log token (doc 04 §7).
10. **Đơn vị**: API dùng kg (SI). Hiển thị và nhập theo `unit_system` của `GET /auth/me`; `null` coi như `metric` (`frontend-standards.md` §3).
    - 1 lb = 0,45359237 kg (định nghĩa quốc tế).
    - Gửi kg làm tròn 2 chữ số thập phân (`body.user_goals.target_weight_kg numeric(5,2)`, `05_body.sql`).
    - Kiểm tra trong khoảng 20–400 kg (`ck_user_goals_target_weight`).
    - Số hiển thị theo vi-VN, tối đa 1 chữ số thập phân. Ngày hiển thị `dd/mm/yyyy` (`frontend-standards.md` §4).
11. **Ngày mục tiêu** nhập bằng `TextField` dạng `dd/mm/yyyy`, vì không có thư viện date picker (`allow_new_dependencies: no`). Điều kiện `target_date > start_date` do server kiểm tra (422, `field="target_date"`).
12. **Component chung**: thêm `TextField` (§4 có nhắc nhưng `fe-core` chưa dựng). Chỉ được sửa component chung có sẵn ở hai chỗ:
    - export `TextField` trong `index.ts`;
    - thêm `accessibilityLabel={label}` cho `SettingsRow` (§4: phần tử bấm được phải có `accessibilityLabel`).
    Thêm file dùng chung mới: `src/types/page.ts`, `src/utils/*.ts`. Module sau dùng lại, không viết lại.
13. **Query key dùng chung**: `['auth','me']` (`useMe`), `['body','goals']`, `['body','goal-types']`. Module khác cần `unit_system`/`permissions` thì dùng `useMe`.
14. **Tab Cá nhân** không có trạng thái "rỗng" thật, vì `GET /auth/me` luôn trả một resource. Trạng thái rỗng áp dụng cho màn Mục tiêu (FEAUTH-18). Màn dạng form (đăng nhập, đăng ký, đổi mật khẩu) thể hiện trạng thái tải bằng `GradientButton loading` và trạng thái lỗi bằng thông điệp tại form.
15. **Màu**: chỉ dùng token trong `theme.ts`. Ảnh 13 dùng nhiều màu icon (xanh lá, tím, xanh ngọc) không có trong theme, nên tạm dùng `primary`, `accentOrange`, `flame` (Q3).
16. `AUTH_REQUIRED = true` sửa trong `src/constants/features.ts`, không phải file core (`frontend/README.md`, `modules.json`). `src/app/account/_layout.tsx` chặn route `/account/*` khi chưa đăng nhập, giống `(tabs)/_layout.tsx`.
17. Không thêm thư viện, không sửa file core. Nếu thấy bắt buộc phải sửa core (ví dụ `client.ts`) thì dừng lại và báo, không tự sửa.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Backend cần làm `GET /auth/devices`, `DELETE /auth/devices/{device_id}` (doc 04 §4.9) và đăng ký mã `device_not_found` ở `Claude_api_respone.md` §10 (đề xuất status 404; trùng câu Q3 của `auth-users`). Khi có, màn "Thiết bị đăng nhập" sẽ thêm danh sách thiết bị và nút đăng xuất từng thiết bị.
- **Q2.** Luồng `email_not_verified` (production `REQUIRE_EMAIL_VERIFICATION=true`) cần màn xác thực email và `POST /auth/verify-email`. Chừng nào backend chưa làm, FE chỉ hiện thông báo. Có cần màn "Quên mật khẩu" khi backend có `/auth/forgot-password` không?
- **Q3.** Có thêm token màu icon cài đặt (xanh lá, tím, xanh ngọc như ảnh 13) vào `src/styles/theme.ts` (file core, owner `fe-core`) không?
- **Q4.** `client.ts` (core) gọi `endSession()` khi gặp `account_disabled`, kể cả với request `/auth/login`. Việc này chạy `router.replace('/login')` ngay trên màn đăng nhập và có thể remount màn, làm mất thông báo lỗi. Jest không phát hiện được vì service bị mock. Owner kiểm tra trên điện thoại; nếu thông báo bị mất thì `fe-core` cần bỏ qua mã này cho request `/auth/login`.
- **Q5.** Tab Cá nhân có cần sửa `locale`, `timezone` (đã có trong `PATCH /auth/me`) và ảnh đại diện không? Hiện để ngoài phạm vi.
- **Q6.** Có cần màn quản trị người dùng (`/users/*`, cho persona admin) trên app di động không? Hiện để ngoài phạm vi.
