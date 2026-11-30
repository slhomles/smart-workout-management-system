# Admin web standards (React + Vite)

> Áp dụng cho mọi code trong `admin-web/` (website quản trị cho `admin` và `content_editor`), do người hay AI viết. Tài liệu này **bổ sung** cho `CLAUDE.md`, `04-auth-strategy.md` §2, §7 và `Claude_api_respone.md`. Khi mâu thuẫn về API, auth hoặc git thì `CLAUDE.md` §3 quyết định.
> Từ khoá PHẢI / KHÔNG ĐƯỢC / NÊN theo nghĩa RFC 2119. Nhóm chốt ngày 30/11/2026.

## 1. Nền tảng

| Hạng mục | Lựa chọn |
|---|---|
| Build | Vite, React 19, TypeScript `strict` (cùng dòng `~6.0` với `frontend/`) |
| Điều hướng | `react-router` (chế độ thư viện, `createBrowserRouter`) |
| Gọi API | Axios, một client duy nhất ở `src/services/api/client.ts` |
| Dữ liệu từ server | `@tanstack/react-query` v5 |
| Giao diện | Ant Design 6 (`antd`, `@ant-design/icons`), locale `vi_VN`, `dayjs` locale `vi` |
| Biểu đồ | `recharts` |
| Font | Be Vietnam Pro (`@fontsource/be-vietnam-pro`), giống app mobile |
| Test | Vitest, `@testing-library/react`, `@testing-library/user-event`, `jsdom`, `msw` |
| Lint | `eslint` (flat config, `typescript-eslint`, `eslint-plugin-react-hooks`) và `prettier` |

Admin web là một ứng dụng riêng. Nó KHÔNG import code của `frontend/`, vì client của app mobile phụ thuộc `react-native` và `expo-secure-store`. Admin web viết lại theo cùng mẫu.

Thư viện đã có trong `admin-web/package.json` thì dùng lại. Muốn thêm thư viện mới, spec PHẢI cho phép (`allow_new_dependencies: yes`), vì `package.json` và lockfile là file bảo vệ.

## 2. Cấu trúc thư mục

```
admin-web/
├── index.html · vite.config.ts · tsconfig*.json · eslint.config.js   # file core
├── .env.example            # VITE_API_URL=http://localhost:8000 (file .env không commit)
└── src/
    ├── main.tsx · App.tsx  # provider (QueryClient, ConfigProvider, router): file core
    ├── app/
    │   ├── router.tsx      # dựng route từ registry: file core
    │   └── features.ts     # registry: MỖI module chỉ thêm đúng 1 dòng import + 1 phần tử
    ├── layout/             # AdminLayout (sidebar, header, đăng xuất): file core
    ├── services/api/       # client.ts, errors.ts, session.ts: file core
    ├── styles/theme.ts     # token Ant Design: file core
    ├── components/common/  # DataTable, StatusTag, ConfirmButton, PageHeader, ErrorState, RequirePermission…
    ├── features/<feature>/
    │   ├── index.ts        # export FeatureDef { key, menu, routes, permission }
    │   ├── pages/ · components/
    │   ├── api.ts          # hàm gọi API của feature, có kiểu
    │   ├── hooks.ts        # hook React Query của feature
    │   ├── types.ts        # kiểu khớp schema backend
    │   └── __tests__/
    └── test/               # setup.ts, msw server, renderWithProviders: file core
```

- `<feature>` dùng đúng tên: `auth`, `dashboard`, `users`, `exercises`, `catalog-refs`, `ai-monitor`, `audit-log`.
- Module chỉ thêm hoặc sửa file trong `src/features/<feature>/`, và thêm một dòng vào `src/app/features.ts`. Muốn có component dùng chung mới thì thêm vào `components/common/`. KHÔNG sửa component chung đang có, trừ khi spec cho phép.
- **File core** chỉ được sửa khi spec có `allow_core_changes: yes`:
  - `src/main.tsx`, `src/App.tsx`, `src/app/router.tsx`, `src/layout/`;
  - `src/services/api/`, `src/styles/theme.ts`, `src/test/`;
  - `vite.config.ts`, `tsconfig*.json`, `eslint.config.js`, `index.html`.

## 3. Gọi API

- Base URL là `import.meta.env.VITE_API_URL + '/api/v1'`. Backend PHẢI có origin của admin web trong `CORS_ORIGINS` (dev dùng `["*"]` được; môi trường khác thì ghi đúng origin, xem `backend/app/core/config.py`).
- Đọc dữ liệu qua `res.data`, không có `.data.data`.
- Danh sách có dạng `{ data, pagination: { next_cursor, has_more } }` (`Claude_api_respone.md` §5):
  - bảng dùng `DataTable`, giữ chồng cursor để có nút "Trang trước" và "Trang sau";
  - KHÔNG hiện tổng số bản ghi hay số trang, vì API không trả `total`;
  - muốn nhảy trang (offset) thì endpoint PHẢI được ghi vào `Claude_api_respone.md` §11 trước.
- Đọc lỗi qua `getErrorCode(err)` (`src/services/api/errors.ts`). Hàm này trả `error.response.data.error.code`, chữ thường.
  - Rẽ nhánh theo `code`, KHÔNG so sánh `message`.
  - Gặp `validation_error` thì đổ `details[].field` vào từng ô của form (`form.setFields`).
  - Gặp `permission_denied` thì hiện trang 403 "Bạn không có quyền thực hiện thao tác này".
- Kiểu dữ liệu giữ **snake_case** như JSON:
  - ID dữ liệu user là `string` (UUID);
  - ID danh mục (`exercise_id`, `equipment_id`, `muscle_group_id`…) là `number` (doc 05 §2.4);
  - thời gian là chuỗi ISO UTC, chỉ đổi sang giờ địa phương khi hiển thị (`dd/mm/yyyy HH:mm`).
- Đơn vị API là SI (kg, cm, giây). Màn admin hiển thị đúng đơn vị SI, không đổi theo `unit_system`.
- Chỉ gọi endpoint đã có trong Swagger (`/docs`) của backend (doc 05 §1.3). Thiếu endpoint thì dừng lại và hỏi, KHÔNG tự bịa.

## 4. Phiên đăng nhập và phân quyền

Theo doc 04 §7, với ngoại lệ dành cho admin web ở ý 1 của mục đó:

- **Lưu token:**
  - `access_token` chỉ nằm trong bộ nhớ (biến module trong `session.ts`);
  - `refresh_token` và `device_id` nằm trong `sessionStorage`. Đóng tab là hết phiên;
  - KHÔNG dùng `localStorage` hay cookie cho token.
- **Đăng nhập:**
  - gọi `POST /auth/login` với `device.platform = "web"`, `device.device_name = "Admin web"`, `device.device_id` lấy từ `sessionStorage` nếu có;
  - xong thì gọi `GET /auth/me`. Nếu `permissions` không có quyền nào trong nhóm quản trị (§4.1) thì báo "Tài khoản không có quyền quản trị" và đăng xuất ngay.
- **Tải lại trang:** access token mất theo bộ nhớ, nên `session.ts` gọi `/auth/refresh` bằng `refresh_token` trong `sessionStorage` trước request đầu tiên.
- **Interceptor:** như doc 04 §7 ý 2–6, nhưng đọc mã lỗi chữ thường:
  - `token_expired`: refresh single-flight, ghi cả hai token rồi retry đúng một lần;
  - `token_invalid`, `token_reused`, `account_disabled`, hoặc refresh thất bại: xoá phiên và về `/login`;
  - logout: gọi `POST /auth/logout` (bỏ qua lỗi mạng), rồi luôn xoá phiên.
  Logic này nằm sẵn trong `client.ts` của `admin-core`. Module KHÔNG tự gắn header hay tự refresh.
- **Phân quyền:** chỉ dựa vào `permissions` của `/auth/me`, không suy ra từ tên role (doc 04 §2.4, §7 ý 7).
  - Mỗi route và mục menu khai báo `permission`, bọc trong `RequirePermission`.
  - Nút thao tác (khoá, publish, retry…) ẩn khi thiếu quyền tương ứng.
  - Ẩn ở giao diện chỉ để tiện dùng; server vẫn là nơi kiểm quyền.

### 4.1. Menu và quyền

| Menu | Feature | Quyền để thấy menu |
|---|---|---|
| Tổng quan | `dashboard` | `system_report:read` |
| Người dùng | `users` | `user:read` |
| Danh mục › Bài tập | `exercises` | `exercise:update` |
| Danh mục › Thiết bị, Nhóm cơ, Giáo án mẫu | `catalog-refs` | `equipment:manage`, `muscle_group:manage`, `plan_template:manage` (từng mục) |
| Giám sát AI | `ai-monitor` | `ai_job:read` |
| Nhật ký | `audit-log` | `audit_log:read` |

"Nhóm quản trị" ở §4 là mọi quyền trong cột phải. Vì vậy `content_editor` chỉ thấy mục Danh mục, còn `user` không đăng nhập được vào admin web.

## 5. Giao diện

- Dùng component của Ant Design. Token đặt trong `src/styles/theme.ts`, truyền qua `ConfigProvider`:
  - `colorPrimary #1E5EFF` (cùng màu chính của app, `frontend-standards.md` §8.1);
  - `fontFamily` Be Vietnam Pro, `borderRadius` 8;
  - có chế độ tối bằng `theme.darkAlgorithm`.
- KHÔNG viết mã màu hay số pixel rời rạc trong màn hình. Lấy màu từ `theme.useToken()` hoặc từ `theme.ts`.
- **Bố cục:**
  - `AdminLayout` gồm sidebar (menu §4.1, thu gọn được) và header (tên hiển thị, role, nút "Đăng xuất");
  - mỗi trang bắt đầu bằng `PageHeader` (tiêu đề, breadcrumb, nút chính bên phải);
  - rộng tối thiểu 1280 px là màn chính, nhưng ở 1024 px không được vỡ bố cục.
- **Trạng thái:** mỗi trang gọi API PHẢI đủ 4 trạng thái: đang tải (`Skeleton` hoặc `loading` của bảng), lỗi (`ErrorState` có nút "Thử lại"), rỗng (`Empty`), có dữ liệu.
- **Trạng thái nghiệp vụ** (trạng thái user, trạng thái nội dung, trạng thái job) hiện bằng `StatusTag`, có chữ tiếng Việt kèm màu, không chỉ dùng màu.
- **Thao tác:**
  - thao tác phá huỷ hoặc ảnh hưởng người khác (xoá, khoá, vô hiệu, gán role, archive, retry) PHẢI có xác nhận (`ConfirmButton`, `Modal.confirm`) nêu rõ đối tượng;
  - nút đang gửi thì `loading` và không bấm lặp được;
  - thành công thì có `message.success`.
- **Form:** nhãn luôn hiện, lỗi hiện dưới từng ô, nút gửi đặt cuối form.
- **Trợ năng:** nút chỉ có icon PHẢI có `aria-label` tiếng Việt. Tiêu đề trang dùng đúng cấp heading. Có thể dùng hết các thao tác bằng bàn phím.
- Chữ hiển thị bằng tiếng Việt. Số theo định dạng Việt Nam (`1.234,5`).
- **An toàn:** KHÔNG dùng `dangerouslySetInnerHTML` với dữ liệu từ API. KHÔNG log token hay dữ liệu cá nhân. Màn admin không hiển thị media riêng của người dùng (ảnh tiến độ, video), theo quyết định của `be-media-delivery`.

## 6. Kích thước và đặt tên

| Đối tượng | Ngưỡng (cảnh báo) |
|---|---|
| Component hoặc hàm | ≤ 40 dòng logic (không tính JSX thuần), ≤ 4 tham số (props gom thành một object có kiểu) |
| File | ≤ 300 dòng (file test được dài hơn) |
| Độ lồng | ≤ 3 cấp |

- Component dùng `PascalCase`, file component trùng tên (`UserTable.tsx`). Hook bắt đầu bằng `use`. File khác dùng kebab-case.
- Biến boolean bắt đầu bằng `is`, `has`, `can`.
- KHÔNG dùng `any`. Kiểu chưa rõ thì dùng `unknown` rồi thu hẹp.
- KHÔNG để `console.log` trong code.

## 7. Kiểm thử

- Mỗi test case trong spec module là **ít nhất một** test Vitest, **ID của test case đứng đầu tên test**: `it('ADMU-01 khoá user hiện hộp xác nhận', …)`. Cổng `tc` của agent flow đọc ID này từ báo cáo JSON của Vitest.
- Test trang dùng `@testing-library/react` và `renderWithProviders` (`src/test/`). Giả API bằng `msw` (handler trong file test hoặc `src/features/<feature>/__tests__/handlers.ts`). KHÔNG gọi backend thật.
- Logic thuần (dựng query, chuyển đổi dữ liệu biểu đồ, kiểm tra quyền) PHẢI có unit test cho cả biên và lỗi.
- Coverage tối thiểu theo `coverage_min` của spec, mặc định 70% dòng.
- Lệnh chạy trong `admin-web/`: `npx tsc --noEmit -p .`, `npx eslint .`, `npx vitest run --coverage`.

## 8. Kiểm tra bằng máy (agent flow)

Spec có `target: admin-web` thì `check_done.py` chạy các cổng `spec`, `protected`, `clean`, `tsc`, `eslint`, `jest` (chạy Vitest), `tc`, `coverage`, `standards`. Cổng `standards` áp ngưỡng ở §6, chỉ cảnh báo. Quét `[ui]` của `frontend-standards.md` §10.7 không áp dụng cho admin web.

Agent không nhìn thấy giao diện, nên sau khi module merge owner PHẢI mở admin web trên trình duyệt để kiểm tra. Thấy lỗi thì chạy lại module.

## 9. Checklist trước khi báo xong một trang

- [ ] Chỉ gọi endpoint có trong Swagger; đọc `res.data`, đọc lỗi qua `getErrorCode`
- [ ] Route và menu khai báo `permission`; nút thao tác ẩn khi thiếu quyền
- [ ] Đủ 4 trạng thái: tải, lỗi (có "Thử lại"), rỗng, dữ liệu
- [ ] Bảng phân trang cursor bằng `DataTable`; không hiện tổng số hay số trang
- [ ] Thao tác phá huỷ có xác nhận; nút đang gửi bị khoá; có thông báo thành công
- [ ] Lỗi `validation_error` hiện đúng ô của form
- [ ] Trạng thái có chữ đi kèm màu; nút chỉ có icon có `aria-label`
- [ ] Không có màu hay kích thước viết cứng ngoài `theme.ts`
- [ ] Kiểu khớp schema backend (snake_case, UUID là string, ID danh mục là number)
- [ ] Mỗi test case trong spec có test Vitest mang đúng ID
- [ ] `tsc`, `eslint`, `vitest` sạch; không có `any`, không `console.log`
- [ ] Không sửa file core, không thêm thư viện khi spec chưa cho phép
