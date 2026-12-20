---
module: fe-session-pose-review
branch: feat/add-session-pose-review
commit_scope: fe-workout
owner: member3
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE xem lại phân tích tư thế trong chi tiết buổi tập

> Người dùng yêu cầu ngày 20/12/2026: chi tiết buổi tập bằng AI phải có phân tích tư thế để xem lại mình sai ở đâu và làm đúng bao nhiêu lần.

## 1. Mục tiêu

Màn chi tiết buổi tập (`fe-workout-history` §2.3 "Chi tiết") chỉ hiện "Hiệp N: x rep". Kết quả phân tích tư thế (tỷ lệ đúng form, rep đạt, lỗi kèm cách sửa) chỉ thấy ở màn tổng kết AI ngay sau khi tập, rời màn là không xem lại được.

Backend đã có đủ: `GET /ai/pose-analyses?set_id=` (quyền `ai:use`) trả phân tích của hiệp kèm `issues[]` (`mistake_id`, `rep_no`), và `GET /exercises/{id_or_slug}` trả `mistakes[]` (tên lỗi, cách sửa). Module chỉ làm phần app.

## 2. Phạm vi

### 2.1. Hiển thị

Trong mục "Bài tập" của màn chi tiết, mỗi hiệp có `source` khác `manual` (`ai_realtime`, `ai_video`) hiện thêm một khối ngay dưới dòng "Hiệp {set_no}: …", **chỉ khi** user có `ai:use`:

| Trạng thái | Nội dung |
|---|---|
| Đang tải | "Đang tải phân tích tư thế…" |
| Lỗi | "Không tải được phân tích tư thế" và nút "Thử lại" (gọi lại) |
| Rỗng (`data: []`) | "Hiệp này chưa có phân tích tư thế" |
| Có dữ liệu | Dòng tóm tắt và nút mở rộng (dưới đây) |

- **Dòng tóm tắt** nối bằng " • ": "Đúng form {formatFormPct(correct_form_pct)}"; "{số rep đạt}/{số rep} rep đạt" khi biết số rep; "{issue_count} lỗi" khi `issue_count > 0`, ngược lại "Không có lỗi".
- **Nút** "Xem chi tiết" / "Ẩn chi tiết" (`accessibilityState.expanded`), mặc định đóng. Mở thì hiện `RepFormList` ("Form từng rep") khi biết số rep, rồi `MistakeList` ("Lỗi tư thế", có dòng "Cách sửa", không có nút "Vì sao?"). Hai component tái dùng của `fe-ai-trainer`.
- Hiệp `manual` và user thiếu `ai:use`: giữ nguyên như cũ, KHÔNG gọi `/ai/pose-analyses`.

### 2.2. Dữ liệu

- `useSetPoseAnalysis(setId)` (`src/hooks/workout/`): `useQuery`, key `['ai', 'pose-analyses', 'set', setId]` (dưới tiền tố mà `useSaveAiSet` đã invalidate), gọi `listPoseAnalyses({ set_id: setId, limit: 1 })`, lấy phần tử đầu (mới nhất).
- Tên lỗi và cách sửa: `useExerciseDetail(exercise.slug)` gọi **một lần cho mỗi bài** có ít nhất một hiệp AI. Bài không có hiệp AI không gọi.
- Hàm thuần `poseReview(analysis, setReps, mistakes)` (`src/screens/workout/pose-review.ts`):
  - **Số rep** = `detected_rep_count`, nếu null thì `setReps` (`reps` của hiệp), nếu vẫn null thì không có (bài giữ isometric).
  - **Form từng rep**: rep 1…số rep; rep "có lỗi" khi có issue cùng `rep_no`. Issue có `rep_no` null không gán cho rep nào.
  - **Số rep đạt** = số rep − số rep có lỗi.
  - **Lỗi gộp** theo `mistake_id`, giữ thứ tự xuất hiện đầu tiên, đếm số lần. Tên = `mistakes[].title` cùng `id`; không tìm thấy (chưa tải xong, lỗi, thiếu quyền) thì "Lỗi tư thế"; cách sửa = `correction_cue` (rỗng hoặc không có thì không hiện).

### 2.3. File được thêm/sửa

- Thêm: `src/hooks/workout/useSetPoseAnalysis.ts`, `src/screens/workout/pose-review.ts`, `src/screens/workout/SetPoseReview.tsx`, test `__tests__/fe-session-pose-review.test.tsx`.
- Sửa: `src/screens/workout/SessionDetailScreen.tsx` (truyền quyền `ai:use`, gắn khối 2.1).

## 3. Ngoài phạm vi

- Phân tích của hiệp chưa lưu được (lỗi `offset_ms` trước PR #134): không khôi phục được, hiện trạng thái rỗng.
- Nút "Vì sao?", khung xương, video kết quả.
- Lọc theo `session_id` ở backend (mỗi buổi có ít hiệp AI nên gọi theo từng hiệp).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/features/fe-workout-history.md`, `docs/features/fe-ai-trainer.md` §2.3, `docs/features/fe-ai-trainer-ux-v3.md` §2.6, §2.7.
- `backend/app/schemas/pose_analysis.py`, `backend/app/api/v1/endpoints/pose_analyses.py`.

## 5. Test cases

Quy ước như `fe-workout-history.md` §5 (mock `@/services/workout`, `@/services/ai-trainer`, `@/services/exercise-wiki`, `@/services/auth`).

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| SPR-01 | `poseReview` | `detected_rep_count` 6; issues: mistake 7 ở rep 1, 2, 3, 4; mistake 8 ở rep 2, 3, và một issue mistake 8 `rep_no` null; mistakes có 7 "Võng hông" (cue "Siết bụng") và 8 "Biên độ ngắn" (cue rỗng) | Rows rep 1–4 "có lỗi", 5–6 "đạt"; 2/6 rep đạt; tallies `[Võng hông • 4 lần (Cách sửa: Siết bụng), Biên độ ngắn • 3 lần (không có cách sửa)]` |
| SPR-02 | `poseReview` | `detected_rep_count` null, `setReps` 8, không có issue; lần khác cả hai null; mistakes rỗng với 1 issue mistake 9 | 8/8 rep đạt; không có rows; lỗi tên "Lỗi tư thế" |
| SPR-03 | Chi tiết | Buổi có hiệp 1 `ai_realtime` (id 501, 6 rep), hiệp 2 `manual`; `listPoseAnalyses` trả phân tích 64,3 %, 6 rep, issues như SPR-01; bấm "Xem chi tiết" | `listPoseAnalyses` gọi đúng 1 lần với `{ set_id: 501, limit: 1 }`; `getExercise` gọi 1 lần với slug của bài; hiện "Đúng form 64,3 % • 2/6 rep đạt • 7 lỗi"; sau khi bấm hiện "Rep 1: có lỗi", "Rep 5: đạt", "Võng hông • 4 lần", "Cách sửa: Siết bụng", nút đổi thành "Ẩn chi tiết" |
| SPR-04 | Chi tiết | `listPoseAnalyses` trả `data: []`; lần khác reject lỗi mạng rồi bấm "Thử lại" và resolve | "Hiệp này chưa có phân tích tư thế"; "Không tải được phân tích tư thế", sau "Thử lại" gọi lần 2 và hiện dòng tóm tắt |
| SPR-05 | Chi tiết | `me` thiếu `ai:use`; buổi chỉ có hiệp `manual` | Không gọi `listPoseAnalyses`, `getExercise`; không có chữ "phân tích tư thế" |

## 6. Quyết định đã chốt

1. Hiển thị trong màn chi tiết buổi có sẵn, không thêm màn mới; khối gắn ngay dưới hiệp để biết lỗi thuộc hiệp nào.
2. Mặc định thu gọn, vì buổi nhiều hiệp AI sẽ rất dài nếu mở hết.
3. Gọi theo từng hiệp bằng `set_id` thay vì thêm bộ lọc `session_id` ở backend: không đổi API, số hiệp AI mỗi buổi nhỏ.
