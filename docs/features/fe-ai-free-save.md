---
module: fe-ai-free-save
branch: feat/add-ai-free-mode-save
commit_scope: fe-ai-trainer
owner: member3
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE lưu hiệp AI ở chế độ tự do và lối vào lịch sử ở tab Tập luyện

> Spec này trả lời câu hỏi Q2 của `fe-ai-trainer.md` và thêm lối vào thứ ba cho `fe-workout-history.md` §2.2. Người dùng chốt hai quyết định ngày 20/12/2026.

## 1. Mục tiêu

Ở **chế độ tự do** (mở AI từ thẻ "AI Chỉnh tư thế" của tab Tập luyện hoặc từ chi tiết bài tập, không có `session_id`), màn tổng kết hiện chỉ báo "Kết quả chưa được lưu" và không có nút lưu (`fe-ai-trainer.md` §2.2). Nguyên nhân: `POST /ai/pose-analyses` cần `set_id`, tức hiệp phải nằm trong một buổi tập.

Module này:
- thêm nút **"Lưu hiệp"** cho chế độ tự do. Hiệp được ghi vào buổi đang tập; chưa có buổi đang tập thì tạo buổi mới;
- thêm link **"Lịch sử ›"** ở mục "Mục tiêu tuần" của tab Tập luyện, mở `/workout/history`.

Không cần sửa backend. Các endpoint đều đã có: `GET /workout-sessions?status=in_progress`, `POST /workout-sessions`, `GET /workout-sessions/{id}`, `POST /workout-sessions/{id}/exercises`, `POST …/sets`, `POST /ai/pose-analyses`.

## 2. Phạm vi

### 2.1. Lưu hiệp ở chế độ tự do

**Quyền:** chỉ hiện phần lưu khi `me.permissions` có cả `ai:use` (màn AI đã kiểm tra) và `workout:manage_own`. Thiếu `workout:manage_own` thì giữ nguyên thông báo cũ của `fe-ai-trainer.md` §2.2 và KHÔNG gọi API ghi.

**Giao diện tổng kết** (chế độ tự do, `rep_count > 0` hoặc bài giữ có thời lượng):
- Dòng chữ phụ: "Hiệp sẽ được lưu vào buổi đang tập. Chưa có buổi thì tạo buổi mới."
- Bài đếm rep có ô "Mức tạ" giống chế độ hiệp, nhưng **để trống**, vì không có hiệp trước hay giáo án để điền sẵn. Bài giữ (isometric) không có ô này.
- Các nút "Lưu hiệp", "Tập lại", "Quay lại". Dùng lại `SaveSetForm` của `SaveSetPanel.tsx`.

**Xác định hiệp đích** (`resolveFreeSaveTarget(exerciseId)` trong `src/screens/ai-trainer/free-save-target.ts`). Chỉ gọi hàm của `src/services/workout.ts`, chạy tuần tự, bước nào lỗi thì ném lỗi ngay:
1. `listSessions({ status: 'in_progress', limit: 1 })`.
2. Có buổi đang tập: `getSession(id)`.
   - Trong buổi đã có bài cùng `exercise.id` thì dùng lại `session_exercise` đó (bài có nhiều dòng thì lấy dòng cuối).
   - Chưa có thì `addSessionExercise(id, { exercise_id, added_via: 'wiki' })`.
3. Chưa có buổi: `startSession({ name: 'Tập với AI' })`, rồi `addSessionExercise(…, { exercise_id, added_via: 'wiki' })`.
4. Trả `{ sessionId, sessionExerciseId, isNewSession }`.

**Lưu** (dùng lại `useSaveAiSet`): thêm tuỳ chọn `resolveTarget`, gọi ở đầu bước 2, trước `createAiSet`.
- Kiểm tra mức tạ sai (bước 1): không gọi API nào, kể cả `resolveFreeSaveTarget`.
- `resolveFreeSaveTarget` lỗi: hiện thông điệp lỗi như lỗi tạo hiệp, giữ nguyên tổng kết, cho bấm lại "Lưu hiệp".
- Bấm lại sau lỗi thì xác định lại từ đầu. Nếu buổi đã được tạo ở lần trước, lần này bước 2 sẽ tìm thấy buổi và bài đó, nên không tạo trùng.
- Sau khi tạo hiệp thành công: `invalidateQueries` cho buổi vừa ghi và cho tiền tố `['workout-sessions']` (để thẻ "Buổi tập đang dở" cập nhật). Không bật đồng hồ nghỉ, vì không có mục tiêu giáo án.
- Bước phân tích (3) và "Thử lại" giữ nguyên như `fe-ai-trainer.md`.

**Đã lưu:** hiện "Đã lưu hiệp {set_no} vào buổi tập", nút "Mở buổi tập" (`router.replace('/workout/session/' + sessionId)`) và nút viền "Quay lại" (`router.back()`).

### 2.2. Lối vào "Lịch sử buổi tập" ở tab Tập luyện

Trong `src/screens/home/WeekGoalSection.tsx`, header "Mục tiêu tuần" thêm link "Lịch sử ›" (`SectionHeader` với `onMore` và `moreLabel="Lịch sử"`), bấm thì `router.push('/workout/history')`.

Mục này chỉ hiện khi có `workout:manage_own`, vì `HomeSections` đã chặn khi thiếu quyền. Không thêm tab (frontend-standards §2).

### 2.3. File được thêm hoặc sửa

- Thêm: `src/screens/ai-trainer/free-save-target.ts`, `src/screens/ai-trainer/FreeSavePanel.tsx`, `__tests__/fe-ai-free-save.test.tsx`.
- Sửa:
  - `src/screens/ai-trainer/AiSummary.tsx` (rẽ nhánh theo quyền);
  - `src/screens/ai-trainer/SaveSetPanel.tsx` (export form để dùng lại);
  - `src/hooks/ai-trainer/useSaveAiSet.ts` (tuỳ chọn `target` nhận hàm);
  - `src/screens/home/WeekGoalSection.tsx`;
  - `src/types/workout.ts`: **chỉ** thêm `'wiki'` vào `AddSessionExerciseRequest.added_via`;
  - `__tests__/fe-ai-trainer-summary.test.tsx`: AITR-15 dùng `me` thiếu `workout:manage_own`.

## 3. Ngoài phạm vi

- Chọn buổi để ghi, hay đổi tên buổi "Tập với AI".
- Tự kết thúc buổi sau khi lưu. Buổi để ở trạng thái đang tập để người dùng tập tiếp hoặc tự kết thúc (kết thúc mới chạy dự đoán phục hồi).
- Đồng hồ nghỉ ở chế độ tự do.
- Màn lịch sử phân tích tư thế riêng.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/features/fe-ai-trainer.md` §2.2 "Giai đoạn summary", "Lưu hiệp", Q2.
- `docs/features/fe-equipment-scanner.md` §2.3 "Điều phối thêm bài", là mẫu xác định buổi đích.
- `docs/features/fe-workout-history.md` §2.2.

## 5. Test cases

| ID | Mô tả | Đầu vào | Kết quả mong đợi |
|---|---|---|---|
| AIFS-01 | Tổng kết chế độ tự do, đủ quyền | `me` có `ai:use`, `workout:manage_own`; 3 rep | Hiện "Hiệp sẽ được lưu vào buổi đang tập. Chưa có buổi thì tạo buổi mới.", ô "Mức tạ" rỗng, "Lưu hiệp", "Tập lại", "Quay lại"; không có "Kết quả chưa được lưu" |
| AIFS-02 | Chưa có buổi đang tập | `listSessions` trả `data []` | `startSession({ name: 'Tập với AI' })`, `addSessionExercise('ws-new', { exercise_id: 15, added_via: 'wiki' })`; trả `isNewSession true` |
| AIFS-03 | Buổi đang tập đã có bài | `getSession` trả buổi có `se-1` cùng `exercise.id 15` | Trả `sessionExerciseId 'se-1'`; `startSession` và `addSessionExercise` 0 lần gọi |
| AIFS-04 | Buổi đang tập chưa có bài | `getSession` trả buổi không có bài 15 | `addSessionExercise('ws-cur', { exercise_id: 15, added_via: 'wiki' })`; `startSession` 0 lần |
| AIFS-05 | Lưu thành công | AIFS-01, nhập "60", bấm "Lưu hiệp" | `createAiSet('ws-new', 'se-new', …weight_kg 60)`, rồi `createPoseAnalysis`; hiện "Đã lưu hiệp 1 vào buổi tập"; "Mở buổi tập" gọi `router.replace('/workout/session/ws-new')` |
| AIFS-06 | Lỗi | (a) mức tạ "abc"; (b) `startSession` lỗi 500 | (a) hiện lỗi mức tạ, `listSessions` 0 lần gọi. (b) hiện thông điệp lỗi, `createAiSet` 0 lần, "Lưu hiệp" bấm lại được |
| AIFS-07 | Thiếu quyền ghi | `me` chỉ có `ai:use` | Hiện "Kết quả chưa được lưu. Mở AI từ một hiệp trong buổi tập để lưu vào sổ tập."; không có "Lưu hiệp" |
| AIFS-08 | Lối vào lịch sử | Tab Tập luyện, bấm "Lịch sử" ở "Mục tiêu tuần" | `router.push('/workout/history')` |

## 6. Quyết định đã chốt

1. Lưu vào buổi đang tập, chưa có thì tạo buổi mới, đặt tên "Tập với AI" (người dùng chốt 20/12/2026). Đây là cùng cách làm của `fe-equipment-scanner` §2.3; backend chỉ cho mỗi người một buổi `in_progress`.
2. `added_via = 'wiki'` cho mọi lần thêm từ chế độ tự do. Đây là giá trị Q2 của `fe-ai-trainer.md` gợi ý; backend chỉ nhận `manual | wiki | equipment_scan`.
3. Xác định buổi đích **lúc bấm lưu**, không phải lúc mở tổng kết, để người dùng bấm "Tập lại" hay "Quay lại" thì không để lại bài rỗng trong buổi.
4. Lối vào lịch sử ở tab Tập luyện đặt tại header "Mục tiêu tuần" (người dùng chốt 20/12/2026), cạnh dải tuần là nơi người dùng xem các buổi đã tập.
