# Admin web: website quản trị Smart Workout

Website dành cho `admin` và `content_editor`: quản lý người dùng và phân quyền, danh mục bài tập, thống kê tổng quan, giám sát AI và nhật ký audit. Chuẩn code nằm ở [docs/guides/admin-web-standards.md](../docs/guides/admin-web-standards.md); đọc toàn bộ file đó trước khi sửa code ở đây (CLAUDE.md §2).

## Chạy local

Cần Node.js 22 bản mới nhất (≥ 22.13, giống CI) và backend đang chạy.

```powershell
cd admin-web
copy .env.example .env      # sửa VITE_API_URL nếu backend không ở localhost:8000
npm ci
npm run dev                 # http://localhost:5173
```

Đăng nhập bằng persona seed, ví dụ `admin@smartworkout.local` (thấy đủ menu) hoặc `editor@smartworkout.local` (chỉ thấy mục Danh mục). Danh sách persona ở `docs/database/test-dataset.md` §2.

## Kiểm tra

```powershell
npx tsc --noEmit -p .
npx eslint .
npx vitest run --coverage
```

Các module của website do agent flow làm (`target: admin-web`, `scripts/agent-flow/README.md`).
