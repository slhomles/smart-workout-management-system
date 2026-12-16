---
module: fe-password-reset
branch: feat/add-password-reset-screens
commit_scope: fe-auth
owner: member3
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE Quên mật khẩu – nhập email, nhận mã 6 chữ số, đặt mật khẩu mới (app di động)

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Người dùng quên mật khẩu tự đặt lại được trên app:
1. ở màn Đăng nhập bấm "Quên mật khẩu?";
2. nhập email, bấm "Gửi mã";
3. nhập mã 6 chữ số nhận qua email và mật khẩu mới, bấm "Đặt lại mật khẩu";
4. quay về màn Đăng nhập với thông báo thành công, đăng nhập bằng mật khẩu mới.

Module không thuộc chức năng đánh số nào của đề tài (`feature = null`). Module trả lời câu hỏi Q2 của spec `fe-auth` ("Có cần màn Quên mật khẩu khi backend có `/auth/forgot-password` không?"): có, nhóm chốt 16/12/2026.

Backend do module `auth-password-reset` làm (phụ thuộc trong `modules.json`). Hợp đồng API ở `docs/architecture/04-auth-strategy.md` §4.8 và `docs/features/auth-password-reset.md` §2.1.

Hiện trạng code (đã merge từ `fe-core`, `fe-auth` PR #32, đăng nhập Google):
- `src/screens/auth/LoginScreen.tsx`: form email/mật khẩu (`useLoginForm`), nút Google, link "Chưa có tài khoản? Đăng ký", banner `notice` đọc từ `useLocalSearchParams` (Map `NOTICE_MESSAGES`: `password_changed`, `registered`).
- `src/screens/auth/form-errors.ts`: `toFormErrors(err, { fields, messages, fieldOf })`, `emptyFormErrors`, `hasFormErrors`. Dùng lại, KHÔNG viết lại.
- `src/utils/validation.ts`: `isValidEmail`, `checkPasswordPolicy`, các hằng `EMAIL_MESSAGE`, `PASSWORD_POLICY_MESSAGE`, `PASSWORD_MISMATCH_MESSAGE`.
- `src/services/auth.ts`, `src/types/auth.ts`: hàm và kiểu của `/auth/*` (chưa có forgot/reset).
- `src/screens/profile/AccountHeader.tsx`: header có nút "Quay lại" (`router.back()`) và tiêu đề `display`. Dùng lại cho hai màn mới.
- Component chung: `Screen` (`keyboardAvoiding`), `TextField`, `GradientButton` (`loading`, `disabled`), `AppText`.
- File core (chỉ dùng, KHÔNG sửa): `src/services/api/client.ts` (chỉ kết thúc phiên với `token_invalid`, `token_reused`, `account_disabled`; mã `verification_token_invalid` 400 không làm mất phiên), `src/services/api/errors.ts` (`getErrorCode`, `getFieldErrors`, `getErrorMessage`, `NETWORK_ERROR`), `src/styles/theme.ts`, `src/app/_layout.tsx`.

## 2. Phạm vi

### 2.1. Màn hình

| Màn hình (file trong `src/screens/`) | Route (`src/app/`) | Ảnh mẫu (`docs/ui-refs/home-workout/`) | Endpoint backend (qua `api`, base `/api/v1`) |
|---|---|---|---|
| Đăng nhập `auth/LoginScreen.tsx` (sửa: thêm link và một `notice`) | `(auth)/login.tsx` (đã có) | không có ảnh riêng; nút theo `08-plan-detail.jpg` | không đổi |
| Quên mật khẩu `auth/ForgotPasswordScreen.tsx` (mới) | `(auth)/forgot-password.tsx` → `/forgot-password` | như màn Đăng nhập | `POST /auth/forgot-password` (công khai) |
| Đặt lại mật khẩu `auth/ResetPasswordScreen.tsx` (mới) | `(auth)/reset-password.tsx` → `/reset-password` | như màn Đăng nhập | `POST /auth/reset-password`, `POST /auth/forgot-password` (gửi lại mã) (công khai) |

Route trong `src/app/` là file mỏng `export { default } from '@/screens/auth/...'` (`frontend-standards.md` §2). Hai màn mới dùng `Screen` với `keyboardAvoiding` và `header={<AccountHeader title="..." />}`.

### 2.2. Luồng bắt buộc

- **Màn Đăng nhập**:
  - Thêm `Pressable` "Quên mật khẩu?" (`accessibilityRole="button"`, `accessibilityLabel="Quên mật khẩu?"`, chữ màu `link`, cao ≥ `sizes.touch`) ngay dưới ô Mật khẩu.
  - Bấm thì `router.push({ pathname: '/forgot-password', params: { email: <email đang gõ, đã trim> } })`.
  - Thêm `notice = "password_reset"` vào `NOTICE_MESSAGES`.
- **Màn Quên mật khẩu**:
  - Đọc `email` từ `useLocalSearchParams` làm giá trị ban đầu của ô Email (không có thì rỗng).
  - Bấm "Gửi mã": `email.trim()`, kiểm tra `isValidEmail`; sai thì hiện lỗi dưới ô và không gọi API.
  - Gọi `forgotPassword({ email })`. Trong lúc chờ, nút `loading` và không gửi lần hai (chặn bằng ref như `useLoginForm`).
  - Thành công: `router.push({ pathname: '/reset-password', params: { email, expires_in: String(res.expires_in) } })`.
  - Lỗi: theo bảng 2.4.
- **Màn Đặt lại mật khẩu**:
  - Đọc `email`, `expires_in` từ `useLocalSearchParams`. Thiếu `email` thì `router.replace('/forgot-password')` (trong `useEffect`) và không hiện form.
  - Hiện đoạn giới thiệu (bảng 2.4); số phút = `Math.ceil(Number(expires_in) / 60)`, `expires_in` thiếu hoặc không phải số dương thì dùng 30.
  - Ô "Mã xác nhận" (`keyboardType="number-pad"`, `textContentType="oneTimeCode"`, `autoComplete="one-time-code"`), "Mật khẩu mới", "Nhập lại mật khẩu mới" (`secureTextEntry`).
  - Bấm "Đặt lại mật khẩu": kiểm tra phía client (mã đúng 6 chữ số sau khi `trim()`; `checkPasswordPolicy`; nhập lại khớp). Sai thì hiện lỗi dưới từng ô, không gọi API.
  - Gọi `resetPassword({ email, code, new_password })` (không gửi ô nhập lại). Nút `loading`, không gửi lần hai.
  - Thành công: `router.replace({ pathname: '/login', params: { notice: 'password_reset' } })`. Không đụng tới `useSession` và SecureStore (người dùng đang chưa đăng nhập; server đã thu hồi mọi refresh token).
  - **Gửi lại mã**: nút phụ dưới nút chính. Khi vào màn bắt đầu đếm ngược 60 giây (vì mã vừa được gửi): trong lúc đếm, nút có nhãn "Gửi lại mã sau {n} giây" và `accessibilityState={{ disabled: true }}`, bấm không làm gì. Hết đếm ngược: nhãn "Gửi lại mã", bấm thì gọi `forgotPassword({ email })`; thành công thì hiện thông báo gửi lại và đếm lại 60 giây; lỗi thì hiện thông điệp theo bảng 2.4 và nút vẫn bấm được.

### 2.3. Service, kiểu, hook, hàm thuần (tên cố định để test mock thống nhất)

| Hàm | File | Gọi | Trả về |
|---|---|---|---|
| `forgotPassword(body)` | `src/services/auth.ts` | `api.post('/auth/forgot-password', body)` | `ForgotPasswordResponse` |
| `resetPassword(body)` | `src/services/auth.ts` | `api.post('/auth/reset-password', body)` | `ResetPasswordResponse` |

Mọi hàm trả `res.data`, không đọc `.data.data` (`Claude_api_respone.md` §1).

Kiểu trong `src/types/auth.ts` (snake_case, khớp `backend/app/schemas/auth.py` sau khi `auth-password-reset` merge):
- `ForgotPasswordRequest`: `email`.
- `ForgotPasswordResponse`: `message`, `expires_in` (số giây).
- `ResetPasswordRequest`: `email`, `code`, `new_password`.
- `ResetPasswordResponse`: `revoked_count`.

Hook: `src/hooks/auth/useResendCooldown.ts`: `useResendCooldown(seconds = 60)` trả `{ remaining, isCoolingDown, restart }`, đếm bằng `setInterval` 1 giây, dọn interval khi unmount.

Hàm thuần trong `src/utils/validation.ts`: `isValidResetCode(code: string): boolean` (đúng `^[0-9]{6}$`, không tự trim) và hằng `RESET_CODE_MESSAGE`.

### 2.4. Nhãn và thông điệp (test khẳng định đúng các chuỗi này)

Tiêu đề màn: "Quên mật khẩu", "Đặt lại mật khẩu".

Nhãn ô nhập (`accessibilityLabel` = nhãn hiển thị): "Email", "Mã xác nhận", "Mật khẩu mới", "Nhập lại mật khẩu mới".

Nút (`accessibilityLabel` = chữ trên nút): "Quên mật khẩu?", "Gửi mã", "Đặt lại mật khẩu", "Gửi lại mã", "Gửi lại mã sau {n} giây", "Quay lại".

| Ngữ cảnh | Điều kiện (rẽ nhánh theo `getErrorCode`, không so `message`) | Thông điệp |
|---|---|---|
| Quên mật khẩu | đoạn giới thiệu | Nhập email đã đăng ký. Chúng tôi sẽ gửi mã 6 chữ số để bạn đặt lại mật khẩu. |
| Đặt lại mật khẩu | đoạn giới thiệu | Nếu {email} đã được đăng ký, mã 6 chữ số đã được gửi tới hộp thư này. Mã có hiệu lực trong {phút} phút. |
| Quên mật khẩu, gửi lại mã | `rate_limit_exceeded` (429) | Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau ít phút. |
| Quên mật khẩu, gửi lại mã, đặt lại | `service_unavailable` (503) | Chức năng đặt lại mật khẩu đang tạm ngưng. Vui lòng thử lại sau. |
| Đặt lại mật khẩu, dưới ô Mã xác nhận | `verification_token_invalid` (400) | Mã không đúng hoặc đã hết hạn. Kiểm tra lại hoặc gửi lại mã. |
| Mọi form | `validation_error` (422) | `details[].message` dưới ô có `field` tương ứng (`email`, `code`, `new_password`); field không có ô thì hiện `getErrorMessage` |
| Mọi form | `network_error` (`NETWORK_ERROR`) và mã khác | `getErrorMessage(err)` (lỗi mạng: "Không kết nối được máy chủ") |
| Client | email rỗng hoặc sai định dạng | Email không hợp lệ |
| Client | mã không đúng 6 chữ số | Mã gồm 6 chữ số |
| Client | mật khẩu mới không đạt doc 04 §6.1 | Mật khẩu cần 8–72 byte, có ít nhất 1 chữ cái và 1 chữ số |
| Client | nhập lại không khớp | Mật khẩu nhập lại không khớp |
| Gửi lại mã thành công | — | Đã gửi lại mã. Vui lòng kiểm tra hộp thư. |
| Màn Đăng nhập | `notice = "password_reset"` | Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới. |

### 2.5. File được thêm, sửa

- Thêm:
  - `src/screens/auth/ForgotPasswordScreen.tsx`, `ResetPasswordScreen.tsx`, cùng hook form và hàm quy lỗi riêng trong `src/screens/auth/` (gợi ý `useForgotPasswordForm.ts`, `useResetPasswordForm.ts`, `password-reset-errors.ts`);
  - route `src/app/(auth)/forgot-password.tsx`, `src/app/(auth)/reset-password.tsx`;
  - `src/hooks/auth/useResendCooldown.ts`;
  - test trong `__tests__/` (gợi ý `fe-password-reset-*.test.ts(x)`).
- Sửa:
  - `src/screens/auth/LoginScreen.tsx`: chỉ thêm link "Quên mật khẩu?" và mục `password_reset` của `NOTICE_MESSAGES`;
  - `src/services/auth.ts`, `src/types/auth.ts`: chỉ thêm hàm và kiểu ở mục 2.3;
  - `src/utils/validation.ts`: chỉ thêm `isValidResetCode`, `RESET_CODE_MESSAGE`.

## 3. Ngoài phạm vi

- Backend (`/auth/forgot-password`, `/auth/reset-password`): module `auth-password-reset`.
- Xác thực email (`/auth/verify-email`), màn "Xác thực email".
- Mở app bằng link trong email (deep link): email chỉ chứa mã.
- Quên mật khẩu trên website quản trị.
- Đọc header `Retry-After` để hiện số phút chính xác: `errors.ts` (core) không đọc header, nên thông điệp 429 dùng "ít phút".
- Sửa file core: `src/services/api/*`, `src/styles/theme.ts`, `src/app/_layout.tsx`, `src/app/(tabs)/_layout.tsx`, `jest.config.js`, `jest.setup.ts`, `eslint.config.js`, `tsconfig.json`, `app.config.ts`. Thêm thư viện (`package.json`, lockfile). Sửa component chung có sẵn (`TextField`, `GradientButton`, `Screen`, `AccountHeader`).
- Kiểm tra giao diện bằng ảnh: agent không nhìn thấy giao diện. Owner mở app trên điện thoại sau khi merge (`frontend-standards.md` §7).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/frontend-standards.md` (toàn bộ; đặc biệt §2, §3, §4, §6, §9, §10.1–§10.3, §10.5, §10.8).
- `docs/ui-refs/home-workout/README.md`; mở `08-plan-detail.jpg` (`GradientButton`).
- `docs/architecture/04-auth-strategy.md` §4.8, §5, §6.1, §7.
- `docs/architecture/Claude_api_respone.md` §1, §3, §10, §10.1.
- `docs/features/auth-password-reset.md` §2.1 (request, response, mã lỗi).
- `docs/features/fe-auth.md` §2.2, §2.4, §5 (quy ước test), §6.
- Code: `src/screens/auth/LoginScreen.tsx`, `useLoginForm.ts`, `form-errors.ts`, `login-errors.ts`, `register-errors.ts`, `src/screens/profile/AccountHeader.tsx`, `ChangePasswordScreen.tsx`, `src/utils/validation.ts`, `src/services/auth.ts`, `src/types/auth.ts`, `src/services/api/client.ts`, `errors.ts`, `src/components/common/*`, `__tests__/fe-auth-login.test.tsx`, `__tests__/fe-auth-password.test.tsx` (mẫu mock service, `expo-router`, lỗi Axios giả).

**Giao diện** (agent mở ảnh để đối chiếu; không viết TC kiểu "giống ảnh"):
- Cùng phong cách màn Đăng nhập: `TextField` nền `surfaceMuted`, `GradientButton` rộng hết màn, link màu `link`, lỗi màu `flame` dưới ô.
- Đoạn giới thiệu dùng `AppText` variant `body`; thông báo gửi lại mã dùng khối nền `primarySoft` như `NoticeBanner` của màn Đăng nhập.
- Nút "Gửi lại mã" là nút chữ (không gradient); khi đang đếm ngược trông rõ là bị khoá (màu `textMuted`).
- Có chế độ tối qua `useTheme()`; phần tử bấm được cao ≥ 44 pt; bàn phím không che ô đang nhập (`keyboardAvoiding`).

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test jest có ID ở đầu tên (`it('FEPWR-01 …')`) và mọi test đó pass.

Quy ước chung (như `fe-auth` §5):
- Không gọi backend thật. Test màn hình dùng `jest.mock('@/services/auth')`; FEPWR-02 kiểm tầng service bằng `jest.spyOn(api, 'post')`.
- `jest.mock('expo-router', ...)` cung cấp `router.push`, `router.replace`, `router.back` (`jest.fn`), `useLocalSearchParams` (mặc định `{}`), `Redirect`.
- Mỗi test bọc trong `QueryClientProvider` (`retry: false`); reset `useSession.setState({ status: 'signedOut', user: null })`.
- Lỗi API giả là `AxiosError` có `response = { status, data: { error: { code, message, details, request_id } } }`; `message` cố ý khác thông điệp màn hiện. Lỗi mạng là `AxiosError` không có `response`.
- Bấm nút qua `getByLabelText(<nhãn>)` hoặc `getByRole('button', { name })`.
- Email giả theo persona seed `demo@smartworkout.local`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FEPWR-01 | `src/utils/validation.ts` | `isValidResetCode` với `"123456"`, `"000042"`, `"12345"`, `"1234567"`, `"12a456"`, `""`, `" 123456"`, `"١٢٣٤٥٦"` (chữ số Ả Rập) | Chỉ hai ca đầu `true`; còn lại `false`. `RESET_CODE_MESSAGE === "Mã gồm 6 chữ số"` |
| FEPWR-02 | `src/services/auth.ts` | `jest.spyOn(api, "post")` trả `{ data: X }`; gọi `forgotPassword({ email: "demo@smartworkout.local" })` và `resetPassword({ email: "demo@smartworkout.local", code: "123456", new_password: "Moi@12345" })` | Gọi đúng `api.post("/auth/forgot-password", { email: "demo@smartworkout.local" })` và `api.post("/auth/reset-password", { email: "demo@smartworkout.local", code: "123456", new_password: "Moi@12345" })`; mỗi hàm trả đúng `X` (không `.data.data`) |
| FEPWR-03 | Màn Đăng nhập | (a) Nhập Email `"  demo@smartworkout.local "`, bấm "Quên mật khẩu?"; (b) Email rỗng, bấm "Quên mật khẩu?"; (c) `useLocalSearchParams` trả `{ notice: "password_reset" }` | (a) `router.push({ pathname: "/forgot-password", params: { email: "demo@smartworkout.local" } })`. (b) `router.push({ pathname: "/forgot-password", params: { email: "" } })`. (c) hiện "Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới." Các notice cũ (`password_changed`, `registered`) vẫn hiện đúng |
| FEPWR-04 | Quên mật khẩu thành công (`ForgotPasswordScreen`) | `useLocalSearchParams` trả `{ email: "demo@smartworkout.local" }`. Bấm "Gửi mã" 2 lần khi `forgotPassword` còn đang chờ; sau đó resolve `{ message: "…", expires_in: 1800 }`. Lặp lại khi params rỗng và người dùng tự nhập `" demo@smartworkout.local "` | Hiện tiêu đề "Quên mật khẩu" và đoạn giới thiệu ở bảng 2.4; ô Email có sẵn giá trị từ params. `forgotPassword` gọi đúng 1 lần với `{ email: "demo@smartworkout.local" }` (đã trim). Sau đó `router.push({ pathname: "/reset-password", params: { email: "demo@smartworkout.local", expires_in: "1800" } })` |
| FEPWR-05 | Quên mật khẩu: lỗi | Client: Email rỗng; Email `"khong-phai-email"`. Server: `forgotPassword` reject 429 `rate_limit_exceeded`; 503 `service_unavailable`; 422 `validation_error` với `details=[{ field: "email", message: "Email sai", code: "value_error" }]`; lỗi mạng | Client: "Email không hợp lệ" dưới ô Email; `forgotPassword` không được gọi. Server: lần lượt "Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau ít phút."; "Chức năng đặt lại mật khẩu đang tạm ngưng. Vui lòng thử lại sau."; "Email sai" dưới ô Email; "Không kết nối được máy chủ". Mọi ca: `router.push` không được gọi; nút "Gửi mã" bấm lại được (lần bấm sau gọi lại `forgotPassword`) |
| FEPWR-06 | Đặt lại mật khẩu: hiển thị (`ResetPasswordScreen`) | (a) params `{ email: "demo@smartworkout.local", expires_in: "1800" }`; (b) params `{ email: "demo@smartworkout.local" }`; (c) params `{}` | (a) hiện tiêu đề "Đặt lại mật khẩu", đoạn "Nếu demo@smartworkout.local đã được đăng ký, mã 6 chữ số đã được gửi tới hộp thư này. Mã có hiệu lực trong 30 phút.", ba ô "Mã xác nhận", "Mật khẩu mới", "Nhập lại mật khẩu mới", nút "Đặt lại mật khẩu" và nút "Gửi lại mã sau 60 giây" có `accessibilityState.disabled = true`. (b) đoạn giới thiệu cũng ghi "30 phút". (c) `router.replace("/forgot-password")`; không có ô "Mã xác nhận" |
| FEPWR-07 | Đặt lại mật khẩu thành công | params như FEPWR-06 (a); session `signedOut`, SecureStore giả rỗng. Nhập Mã `"123456"`, Mật khẩu mới và Nhập lại `"Moi@12345"`; bấm "Đặt lại mật khẩu" 2 lần khi `resetPassword` còn chờ; sau đó resolve `{ revoked_count: 2 }` | `resetPassword` gọi đúng 1 lần với đúng `{ email: "demo@smartworkout.local", code: "123456", new_password: "Moi@12345" }` (không có key của ô nhập lại). Sau đó `router.replace({ pathname: "/login", params: { notice: "password_reset" } })`. Session vẫn `signedOut`; SecureStore không có `access_token`, `refresh_token` |
| FEPWR-08 | Đặt lại mật khẩu: kiểm tra phía client | Lần lượt: Mã `"12345"`; Mã `"12a456"`; Mật khẩu mới `"abcdefgh"`; Nhập lại khác Mật khẩu mới (mã và mật khẩu hợp lệ) | Lần lượt: "Mã gồm 6 chữ số" dưới ô Mã xác nhận (2 ca); "Mật khẩu cần 8–72 byte, có ít nhất 1 chữ cái và 1 chữ số" dưới ô Mật khẩu mới; "Mật khẩu nhập lại không khớp". Mọi ca: `resetPassword` không được gọi |
| FEPWR-09 | Đặt lại mật khẩu: lỗi API | Mã và mật khẩu hợp lệ. `resetPassword` reject lần lượt: 400 `verification_token_invalid`; 422 `validation_error` với `details=[{ field: "new_password", message: "Mật khẩu phải có ít nhất 1 chữ số", code: "value_error" }]`; 422 với `details=[{ field: "code", message: "Mã sai định dạng", code: "value_error" }]`; 503 `service_unavailable`; lỗi mạng | Lần lượt: "Mã không đúng hoặc đã hết hạn. Kiểm tra lại hoặc gửi lại mã." dưới ô Mã xác nhận; "Mật khẩu phải có ít nhất 1 chữ số" dưới ô Mật khẩu mới; "Mã sai định dạng" dưới ô Mã xác nhận; "Chức năng đặt lại mật khẩu đang tạm ngưng. Vui lòng thử lại sau."; "Không kết nối được máy chủ". Mọi ca: `router.replace` không được gọi; session vẫn `signedOut`; nút "Đặt lại mật khẩu" bấm lại được |
| FEPWR-10 | Gửi lại mã | `jest.useFakeTimers()`; params như FEPWR-06 (a). (a) Bấm nút gửi lại khi đang đếm ngược; tiến 59 giây; tiến thêm 1 giây; bấm "Gửi lại mã", `forgotPassword` resolve. (b) Hết đếm ngược, bấm "Gửi lại mã", `forgotPassword` reject 429 `rate_limit_exceeded`. (c) Unmount màn khi đang đếm ngược | (a) Lần bấm đầu không gọi `forgotPassword`. Sau 59 giây nhãn là "Gửi lại mã sau 1 giây"; sau 60 giây nhãn là "Gửi lại mã", `disabled` không còn. Bấm thì `forgotPassword` gọi đúng 1 lần với `{ email: "demo@smartworkout.local" }`; hiện "Đã gửi lại mã. Vui lòng kiểm tra hộp thư."; nhãn trở lại "Gửi lại mã sau 60 giây". (b) hiện "Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau ít phút."; nhãn vẫn "Gửi lại mã" và bấm được. (c) interval của `useResendCooldown` được dọn: `jest.spyOn(global, "clearInterval")` ghi nhận lời gọi với đúng id mà `setInterval` của hook trả về |
| FEPWR-11 | Nút Quay lại | Render `ForgotPasswordScreen` và `ResetPasswordScreen` (params như FEPWR-06 (a)); bấm "Quay lại" ở từng màn | Mỗi màn: `router.back()` được gọi 1 lần |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (nhóm chốt 16/12/2026, kèm căn cứ):**

1. **Mã 6 chữ số gõ tay**, không dùng deep link (doc 04 §4.8). Ô mã dùng bàn phím số và gợi ý tự điền mã một lần.
2. **Không lộ email có tồn tại**: màn Đặt lại mật khẩu luôn mở sau khi gửi thành công, đoạn giới thiệu viết "Nếu {email} đã được đăng ký…" đúng như backend trả cùng phản hồi cho mọi email.
3. **Mã lỗi** chỉ dùng mã đã đăng ký: `verification_token_invalid` (400, mới ở `Claude_api_respone.md` §10.1), `validation_error`, `rate_limit_exceeded`, `service_unavailable`. `client.ts` (core) không kết thúc phiên với các mã này, nên module không cần sửa core.
4. **Đếm ngược 60 giây** cho nút gửi lại để tránh chạm giới hạn của backend (3 lần mỗi giờ mỗi email, 10 lần mỗi giờ mỗi IP, doc 04 §6.3).
5. **Đặt lại thành công thì về màn Đăng nhập** bằng `router.replace` kèm `notice=password_reset`, không tự đăng nhập (endpoint không trả token; server đã thu hồi mọi refresh token).
6. **Dùng lại** `AccountHeader` (nút Quay lại), `form-errors.ts`, `isValidEmail`, `checkPasswordPolicy`, `TextField`, `GradientButton`; KHÔNG viết lại. Không sửa component chung có sẵn.
7. Không thêm thư viện, không sửa file core. Nếu thấy bắt buộc phải sửa core thì dừng lại và báo, không tự sửa.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Có cần nút "Quên mật khẩu?" ở màn Đổi mật khẩu (tab Cá nhân) cho người đã đăng nhập nhưng quên mật khẩu hiện tại không? Hiện để ngoài phạm vi.
