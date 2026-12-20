---
module: be-hide-video-sessions
branch: fix/hide-video-sessions-from-history
commit_scope: workout
owner: member3
target: backend
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: BE ẩn buổi "Phân tích video" khỏi danh sách buổi tập

> Người dùng chốt ngày 20/12/2026: lịch sử phân tích video nằm riêng ở mục "Phân tích video đã quay"; màn "Lịch sử buổi tập" chỉ có buổi tập thật. Lọc ở backend.

## 1. Mục tiêu

`POST /api/v1/ai/video-jobs/upload` (phím tắt tải video từ máy, commit `f6205c1`) chưa có hiệp sẵn. Nó gọi `workout_ai_service.create_quick_ai_video_set`, hàm này tạo một buổi `completed` tên "Phân tích video: {bài}" với `started_at = ended_at`, chứa đúng một hiệp `source = ai_video`. Buổi này chỉ để video có `set_id`. Hiện nó vẫn hiện trong `GET /workout-sessions` nên lẫn vào "Lịch sử buổi tập" của app.

Module này bỏ các buổi đó khỏi `GET /api/v1/workout-sessions`.

## 2. Phạm vi

**Buổi chỉ để phân tích video** là buổi thoả **cả ba** điều kiện:
1. `ended_at = started_at`. Buổi tạo nhanh đặt hai mốc này bằng cùng `now`; buổi người dùng tự kết thúc luôn có `ended_at` muộn hơn.
2. Có ít nhất một hiệp.
3. Mọi hiệp đều có `source = ai_video`.

Chỉ dùng điều kiện 3 là không đủ. Phân tích video cho một hiệp của buổi tập thật cũng đổi `source` của hiệp đó thành `ai_video` (`apply_ai_rep_events`). Một buổi thật chỉ có hiệp đó sẽ bị ẩn nhầm.

**Thay đổi:** `crud.workout.list_session_summaries` thêm điều kiện loại các buổi trên. Áp dụng cho mọi giá trị `status` và mọi trang cursor. Không thêm query param, không đổi schema response, không đổi mã lỗi.

**Không đổi:**
- `GET /workout-sessions/{id}`: vẫn đọc được buổi video theo id.
- `GET /ai/video-jobs`: danh sách video của tôi, lấy theo job.
- `v_session_summary` và các số liệu dashboard.

## 3. Ngoài phạm vi

- Thêm cột đánh dấu loại buổi (cần migration).
- Bỏ buổi video khỏi thống kê dashboard.
- Đổi cách `upload` tạo hiệp.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `backend/app/services/workout_ai_service.py` (`create_quick_ai_video_set`, `apply_ai_rep_events`).
- `docs/features/fe-workout-history.md`.

## 5. Test cases

| ID | Mô tả | Đầu vào | Kết quả mong đợi |
|---|---|---|---|
| HVS-01 | Buổi tạo nhanh bị ẩn | User `newbie`: `create_quick_ai_video_set` cho một bài AI; `GET /workout-sessions` và `?status=completed` | Id buổi video không có trong cả hai danh sách; `GET /workout-sessions/{id}` vẫn 200 |
| HVS-02 | Buổi thật có hiệp video vẫn hiện | Buổi tập thật đã kết thúc (`ended_at > started_at`), hiệp duy nhất có `source = ai_video` | Buổi có trong `GET /workout-sessions` |
| HVS-03 | Buổi rỗng và buổi đang tập vẫn hiện | Buổi `in_progress` chưa có hiệp | Buổi có trong `GET /workout-sessions?status=in_progress` |

## 6. Quyết định đã chốt

1. Lọc ở backend, không lọc theo tên (người dùng chốt 20/12/2026).
2. Thêm điều kiện `ended_at = started_at` để không ẩn nhầm buổi thật có hiệp được phân tích bằng video (mục 2).
