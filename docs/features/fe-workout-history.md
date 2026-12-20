---
module: fe-workout-history
branch: feat/add-workout-history-screens
commit_scope: fe-workout
owner: member3
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE Lịch sử buổi tập – danh sách và chi tiết buổi đã tập

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Làm bước 7 của Use Case UC10-user "Ghi buổi tập" (báo cáo đồ án, Bảng 2.4): "Người dùng xem danh sách buổi tập (lọc theo trạng thái, mới nhất trước) và chi tiết từng buổi". Trước module này app không có màn nào mở lại buổi đã kết thúc: màn tổng kết chỉ hiện ngay sau khi bấm kết thúc, mục "Lịch sử" của tab Báo cáo chỉ có số đếm (`fe-dashboard`).

Backend đã có đủ: `GET /workout-sessions` (lọc `status`, cursor, sắp `started_at` giảm dần) và `GET /workout-sessions/{id}` (quyền `workout:manage_own`). Module chỉ làm phần app.

## 2. Phạm vi

### 2.1. Màn hình

| Màn hình (`src/screens/workout/`) | Route (`src/app/workout/`) | Endpoint |
|---|---|---|
| Danh sách `WorkoutHistoryScreen.tsx` | `history/index.tsx` → `/workout/history` | `GET /workout-sessions?status=&limit=20&cursor=` |
| Chi tiết `SessionDetailScreen.tsx` | `history/[id].tsx` → `/workout/history/{id}` | `GET /workout-sessions/{id}` |

Route là file mỏng `export { default } from '@/screens/...'`. Stack và kiểm tra đăng nhập dùng `src/app/workout/_layout.tsx` đã có. Header của cả hai màn là `AccountHeader` (`src/screens/profile/AccountHeader.tsx`, có nút "Quay lại"), giống `ReportsScreen` của `fe-dashboard`.

### 2.2. Lối vào (nút bấm)

1. **Tab Báo cáo, mục "Lịch sử"** (`src/screens/dashboard/HistorySection.tsx`): thêm nút viền "Xem lịch sử buổi tập" ở cuối thẻ, **chỉ khi** có `workout:manage_own` (prop mới `canOpenSessions`, `ReportScreen` truyền `access.canViewRecovery`). Bấm → `router.push('/workout/history')`. Mục này vẫn không gọi `/workout-sessions`.
2. **Màn tổng kết** (`WorkoutSummaryScreen.tsx`): thêm nút viền "Xem lịch sử buổi tập" ngay dưới "Về trang chủ" → `router.push('/workout/history')`.

3. **Tab Tập luyện, mục "Mục tiêu tuần"** (thêm ngày 20/12/2026 ở `fe-ai-free-save.md` §2.2): link "Lịch sử ›" ở header → `router.push('/workout/history')`.

Hai lối vào đầu khớp hai lúc người dùng cần xem lại: khi xem số liệu tuần (tab Báo cáo), và ngay sau khi vừa tập xong.

### 2.3. Luồng bắt buộc

**Quyền**: theo `me.permissions` (`useMe`). Thiếu `workout:manage_own` thì cả hai màn hiện `EmptyState` "Bạn không có quyền dùng tính năng tập luyện" và KHÔNG gọi API buổi tập.

**Danh sách** (`/workout/history`, tiêu đề "Lịch sử buổi tập"):
- Hàng chip lọc: "Tất cả" (không gửi `status`), "Hoàn thành" (`completed`), "Đã huỷ" (`abandoned`), "Đang tập" (`in_progress`). Mặc định "Tất cả". Chip đang chọn có `accessibilityState.selected = true`.
- Dữ liệu: `useSessionHistory(status)` = `useInfiniteQuery`, key `['workout-sessions', 'history', status ?? 'all']`, `limit` 20, trang đầu không gửi `cursor`, trang sau gửi `next_cursor` khi `has_more`. Key nằm dưới tiền tố `['workout-sessions']` nên kết thúc buổi (đã invalidate tiền tố này) thì danh sách tự tải lại.
- `FlatList`, cuộn tới cuối thì `fetchNextPage` (chỉ khi `hasNextPage` và không đang tải). Trang sau lỗi: giữ các trang đã có, hiện thông điệp lỗi và nút "Thử lại".
- Mỗi buổi là một `ListItem` có mũi tên:
  - `title` = `name`, hoặc "Buổi tập" khi `name` null;
  - `badge` = nhãn trạng thái: `completed` "Hoàn thành", `abandoned` "Đã huỷ", `in_progress` "Đang tập" (chữ, không chỉ màu);
  - `meta` = `formatSessionMeta(session)` (mục 2.4).
- Bấm buổi `in_progress` → `router.push('/workout/session/' + id)` (tiếp tục tập). Buổi khác → `router.push('/workout/history/' + id)`.
- Trạng thái: đang tải `LoadingState`; lỗi `ErrorState` với `screenErrorMessage(err)` và "Thử lại"; rỗng: "Chưa có buổi tập nào" khi lọc "Tất cả", "Không có buổi tập ở trạng thái này" khi lọc trạng thái khác.

**Chi tiết** (`/workout/history/{id}`, tiêu đề "Chi tiết buổi tập"):
- Dữ liệu `useWorkoutSession(id)` (đã có). Đang tải: `LoadingState`. Lỗi: `ErrorState` với `screenErrorMessage(err)` và "Thử lại". 404 `workout_session_not_found`: `EmptyState` "Không tìm thấy buổi tập" (header đã có "Quay lại"). Không dùng `SessionQueryStatus` vì component đó tự bọc `Screen`.
- `status = in_progress` → `router.replace('/workout/session/' + id)`.
- Hiện: tên buổi (hoặc "Buổi tập"); dòng "{nhãn trạng thái} • {formatSessionDateTime(started_at)}"; hai `StatCard` giống màn tổng kết (thời lượng, khối lượng theo `unit_system`, số hiệp, tổng rep); "RPE cả buổi: {formatNumber(session_rpe)}" khi khác null; "Ghi chú: {notes}" khi khác null.
- Mục "Bài tập": mỗi bài theo `order_no` hiện tên bài và mỗi hiệp một dòng "Hiệp {set_no}: {formatSetValue(set, unit)}". Bài không có hiệp: "Chưa ghi hiệp nào".
  - Hiệp AI có thêm khối phân tích tư thế ngay dưới dòng hiệp (thêm ngày 20/12/2026, spec `fe-session-pose-review.md`).
- KHÔNG gọi `POST …/predict-recovery`. Gọi lại sẽ ghi đè dự đoán đã lưu của buổi cũ bằng dữ liệu và hệ số cá nhân hiện tại. Trạng thái phục hồi hiện tại xem ở trang chủ và tab Báo cáo.
- KHÔNG hiện `est_calories_kcal` (như `fe-workout` §6 ý 12).

### 2.4. Hàm thuần (`src/screens/workout/workout-format.ts`)

- `formatSessionDateTime(iso)`: giờ địa phương của máy, dạng `dd/mm/yyyy HH:mm` (giờ, phút có 2 chữ số). Chuỗi không đọc được ngày thì trả nguyên chuỗi.
- `formatSessionMeta(session)`: nối bằng " • " các phần: `formatSessionDateTime(started_at)`; "{formatNumber(duration_minutes, 0)} phút" khi `duration_minutes` khác null; "{completed_set_count} hiệp".
- `SESSION_STATUS_LABELS = { completed: 'Hoàn thành', abandoned: 'Đã huỷ', in_progress: 'Đang tập' }`.

### 2.5. File được thêm/sửa

- Thêm: `src/screens/workout/WorkoutHistoryScreen.tsx`, `SessionDetailScreen.tsx` (và component con trong `src/screens/workout/`), `src/hooks/workout/useSessionHistory.ts`, route `src/app/workout/history/index.tsx`, `history/[id].tsx`, test `__tests__/fe-workout-history.test.tsx`.
- Sửa: `src/screens/workout/workout-format.ts` (thêm hàm 2.4), `WorkoutSummaryScreen.tsx` (nút 2.2 ý 2, tách hàm số liệu dùng chung), `src/screens/dashboard/HistorySection.tsx` và `ReportScreen.tsx` (nút 2.2 ý 1).

## 3. Ngoài phạm vi

- Sửa, xoá buổi đã kết thúc; sửa hiệp đã ghi.
- Lọc theo khoảng ngày (backend chưa có tham số `from`, `to` cho `/workout-sessions`).
- Hiện lại dự đoán phục hồi của buổi cũ (`GET /recovery/predictions` chưa lọc được theo buổi).
- Hiện calo ước tính.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/frontend-standards.md` (toàn bộ), `docs/ui-refs/home-workout/README.md` (ảnh 04: danh sách trong thẻ, ảnh 11: thẻ số liệu).
- `docs/features/fe-workout.md` §2.2 "Tổng kết", §2.3, §2.4, §5 (quy ước test); `docs/features/fe-dashboard.md` §2.2 ý 3.
- `backend/app/api/v1/endpoints/workout_sessions.py`, `backend/app/schemas/workout.py`.

## 5. Test cases

Quy ước test như `fe-workout.md` §5 (mock `@/services/workout`, `@/services/auth`, `expo-router`; `QueryClientProvider` không retry).

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FEWH-01 | `formatSessionDateTime`, `formatSessionMeta` | ISO `2026-11-26T02:05:00Z` trên máy múi giờ bất kỳ; buổi 52,4 phút, 3 hiệp; buổi `duration_minutes` null; chuỗi không phải ngày | Ngày giờ theo giờ địa phương dạng `dd/mm/yyyy HH:mm`; meta "{ngày giờ} • 52 phút • 3 hiệp"; bỏ vế phút khi null; chuỗi sai giữ nguyên |
| FEWH-02 | Danh sách | Trang đầu 2 buổi (`completed`, `abandoned`), `has_more = false` | Gọi `listSessions({ limit: 20 })` không có `status`, `cursor`; hiện tên, nhãn "Hoàn thành", "Đã huỷ", meta |
| FEWH-03 | Danh sách | Bấm chip "Hoàn thành", rồi "Đang tập" | Gọi `listSessions({ status: 'completed', limit: 20 })`, rồi `status: 'in_progress'`; chip đang chọn có `selected` |
| FEWH-04 | Danh sách | Bấm buổi `completed`; bấm buổi `in_progress` | `router.push('/workout/history/ws-done')`; `router.push('/workout/session/ws-cur')` |
| FEWH-05 | Danh sách | Trang đầu `has_more = true`, `next_cursor = 'c2'`; cuộn tới cuối | Gọi lần hai với `cursor: 'c2'`; hiện cả buổi của trang 2 |
| FEWH-06 | Danh sách | Rỗng ở "Tất cả"; rỗng ở "Đã huỷ"; lỗi mạng rồi "Thử lại" | "Chưa có buổi tập nào"; "Không có buổi tập ở trạng thái này"; `ErrorState` "Không kết nối được máy chủ", bấm "Thử lại" gọi lại và hiện dữ liệu |
| FEWH-07 | Cả hai màn | `me` thiếu `workout:manage_own` | "Bạn không có quyền dùng tính năng tập luyện"; không gọi `listSessions`, `getSession` |
| FEWH-08 | Chi tiết | Buổi `completed` có 2 bài, bài 1 có 2 hiệp (8 × 60 kg), bài 2 không có hiệp, `session_rpe = 8`, `notes = 'Ổn'` | Hiện tên, "Hoàn thành • …", "52 phút", "1.440 kg", "Hiệp 1: 8 × 60 kg", "Chưa ghi hiệp nào", "RPE cả buổi: 8", "Ghi chú: Ổn"; KHÔNG gọi `predictRecovery`; không có chữ "kcal" |
| FEWH-09 | Chi tiết | Buổi `in_progress`; `getSession` 404 `workout_session_not_found` | `router.replace('/workout/session/ws-cur')`; "Không tìm thấy buổi tập" |
| FEWH-10 | Lối vào | Màn tổng kết: bấm "Xem lịch sử buổi tập". Tab Báo cáo có `workout:manage_own`: bấm nút cùng tên; tab Báo cáo thiếu quyền | `router.push('/workout/history')` cả hai lần; thiếu quyền thì không có nút |

## 6. Quyết định đã chốt

1. Lối vào đặt ở mục "Lịch sử" của tab Báo cáo và màn tổng kết (mục 2.2), không thêm tab (frontend-standards §2: module KHÔNG thêm tab).
2. Chi tiết buổi cũ không chạy lại dự đoán phục hồi (mục 2.3), vì `predict-recovery` ghi đè bản dự đoán đã lưu của buổi.
3. Chip "Đang tập" được giữ để đủ lọc theo cả ba trạng thái của UC10; bấm buổi đang tập thì mở màn đang tập, không mở chi tiết.
4. Màn chi tiết có header "Quay lại" nên trạng thái 404 không thêm nút "Về trang chủ" như màn tổng kết.
