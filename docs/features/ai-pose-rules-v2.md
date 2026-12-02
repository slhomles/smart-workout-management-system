---
module: ai-pose-rules-v2
branch: feat/add-ai-pose-rules-v2
commit_scope: ai-pose-rules-v2
owner: phuc
target: ai-services
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: AI Pose Rules Engine v2 (Tilt, Alignment, Valgus & Isometric)

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Mở rộng engine phân tích tư thế phía Python (`ai-services/app/video_worker/`) để hỗ trợ thêm 3 kiểu kiểm tra tư thế ngoài góc 3 điểm (`segment_tilt`, `x_alignment`, `knee_valgus`) và chế độ bài tập giữ tĩnh `mode: "isometric"` (như Plank), **tương thích ngược 100%** với định dạng `shared/constants/pose-rules.json` hiện tại (`version: 1`) và chuẩn bị sẵn để module `fe-pose-rules-v2` mở rộng danh mục bài tập từ 6 lên 15 bài. Thuộc chức năng 5 và chức năng 6.

## 2. Phạm vi

**QUAN TRỌNG:** Module này **KHÔNG sửa file `shared/constants/pose-rules.json` thật** (để không làm lệch test `frontend/` trước khi `fe-pose-rules-v2` vào `main`). Toàn bộ tính năng v2 được test bằng fixture JSON đầy đủ, đồng thời nới `AVW-01` trong `test_video_worker_rules.py` để chấp nhận tập siêu (superset) của 6 slug gốc.

### 2.1. File thêm / sửa trong `ai-services/`

| File | Hành động | Mô tả |
|---|---|---|
| `ai-services/app/video_worker/rules.py` | Mở rộng | Hỗ trợ field tùy chọn `mode` (`"reps"` mặc định \| `"isometric"`), `hold_joint` (bắt buộc khi `mode == "isometric"`), `rep` (tùy chọn `None` khi `mode == "isometric"`), và `FormCheck.check_type` (`"joint_angle"` mặc định \| `"segment_tilt"` \| `"x_alignment"` \| `"knee_valgus"`) + các tham số tương ứng |
| `ai-services/app/video_worker/geometry.py` | Mở rộng | Thêm hàm thuần `measure_segment_tilt`, `measure_x_alignment`, `measure_knee_valgus` (tất cả làm tròn nửa lên 2 chữ số thập phân, kiểm hữu hạn và `min_visibility`) |
| `ai-services/app/video_worker/form_check.py` | Mở rộng | Đánh giá đủ 4 loại `FormCheck` (vẫn nhận `measure_fn` cho `joint_angle` để `PoseStabilizer` lọc mượt góc khớp; 3 kiểu mới hỗ trợ cả chế độ raw và stabilized) |
| `ai-services/app/video_worker/analyzer.py` | Mở rộng | Khi `rule.mode == "isometric"`: bỏ qua `RepCounter`, kiểm tra `hold_joint` hiện diện, chấm `checks` ở pha `"hold"`, tính `correct_form_pct`, `overall_score` (= `correct_form_pct` khi `evaluated > 0`), và sinh `feedback_summary` theo thời gian giữ tư thế |
| `ai-services/app/video_worker/feedback.py` | Mở rộng | Thêm `build_isometric_feedback(hold_ms, mistake_frames)` ngắn gọn <= 500 ký tự tiếng Việt |
| `ai-services/tests/test_video_worker_rules.py` | Cập nhật nhẹ | `AVW-01` đổi kiểm tra `sorted(rules.exercises) == SIX_SLUGS` thành `set(SIX_SLUGS) <= set(rules.exercises)` và kiểm tra động mọi slug trong file thật (để không vỡ khi `fe-pose-rules-v2` mở rộng `pose-rules.json`) |
| `ai-services/tests/test_video_worker_rules_v2.py` | Tạo mới | Unit test phủ toàn bộ `APRV-01`..`APRV-14` |

### 2.2. Đặc tả mở rộng tương thích ngược cho `pose-rules.json` (dùng chung với `fe-pose-rules-v2`)

Tất cả các field mới đều là **tùy chọn** trên `version: 1`; JSON v1 cũ hợp lệ 100%:

1. **Cấp `exercise`:**
   - `mode`: `"reps"` (mặc định nếu vắng) hoặc `"isometric"`.
   - Khi `mode == "reps"`: bắt buộc có `rep` như cũ; `hold_joint` được bỏ qua (`None`).
   - Khi `mode == "isometric"`: `rep` là `null` (hoặc vắng); bắt buộc có `hold_joint` là bộ 3 khớp `JointName` hợp lệ (ví dụ `["shoulder", "hip", "ankle"]`).
   - Tập `Phase` hợp lệ: `"eccentric"`, `"bottom"`, `"concentric"`, `"top"`, **`"hold"`**.
2. **Cấp `checks[i]`:**
   - `type`: chuỗi tùy chọn, mặc định `"joint_angle"`. Các giá trị hợp lệ:
     - **`"joint_angle"`** (hiện tại): dùng `joint` (3 khớp), `min_deg` / `max_deg` trong `[0, 180]`.
     - **`"segment_tilt"`**: đo góc nghiêng của đoạn thẳng 2 khớp `segment: [A, B]` (2 phần tử `JointName`) so với trục `axis: "vertical" | "horizontal"` trong `[0°, 90°]`:
       - Vector `v = (B.x - A.x, B.y - A.y)`.
       - `vertical`: `atan2(|vx|, |vy|) * 180 / pi` (`0°` = thẳng đứng, `90°` = nằm ngang).
       - `horizontal`: `atan2(|vy|, |vx|) * 180 / pi` (`0°` = nằm ngang, `90°` = thẳng đứng).
       - Chọn bên có `min(conf(A), conf(B))` cao hơn (`>= min_visibility`, hòa chọn `left`).
       - Cận `min_deg` / `max_deg` trong `[0, 90]`, ít nhất một cận khác `null`, `min_deg <= max_deg`. Vi phạm nghiêm ngặt (`< min_deg` hoặc `> max_deg`).
     - **`"x_alignment"`**: đo độ lệch ngang chuẩn hoá theo chiều dài thân (`torso_len = hypot(shoulder - hip)` cùng bên) giữa 2 khớp `points: [A, B]` (2 phần tử `JointName`):
       - `ratio = round_half_up(|A.x - B.x| / torso_len, 2)` (nếu `torso_len == 0` hoặc khớp thiếu visibility → `None`).
       - Cận `max_ratio` (số dương hữu hạn `> 0`, `<= 5.0`); vi phạm khi `ratio > max_ratio`.
       - Trong `PoseViolation`, `joint` lưu `(A, B, B)` (hoặc 2 khớp + điểm tham chiếu nhất quán với `skeleton_segments`) và `measured_angle_deg` lưu giá trị `ratio` (để giữ nguyên schema `PoseViolation` không vỡ hợp đồng).
     - **`"knee_valgus"`**: đo tỷ lệ khoảng cách ngang 2 gối / 2 hông (dành cho góc chính diện):
       - Yêu cầu cả 4 điểm (`left_knee`, `right_knee`, `left_hip`, `right_hip`) có `visibility >= min_visibility` và `hip_width = |left_hip.x - right_hip.x| > 0`.
       - `ratio = round_half_up(|left_knee.x - right_knee.x| / hip_width, 2)`.
       - Cận `min_ratio` (số trong `(0, 2.0]`); vi phạm khi `ratio < min_ratio` (2 gối chụm vào trong).
       - `side` trong `PoseViolation` là `"left"` (hoặc quy ước cố định `"left"` khi đối xứng 2 bên).

### 2.3. Quy tắc `PoseAnalyzer` ở chế độ `mode: "isometric"`

- Mỗi frame có `hold_joint` nhìn thấy rõ (`measure_joint` khác `None`):
  - Tăng `measured_frames += 1`, đánh giá `checks` với `phase = "hold"`, tăng `evaluated_frames += 1` (và `violating_frames += 1` nếu có vi phạm sau debounce nếu bật stabilizer).
  - `FrameMark.rep_count` luôn bằng `0`.
- Khi `finish()`:
  - `rep_events = []`.
  - `correct_form_pct = correct_form_pct(evaluated_frames, violating_frames)`.
  - `overall_score = correct_form_pct` (nếu `evaluated_frames > 0`, ngược lại `None`).
  - `hold_ms = round(measured_frames * 1000 / fps)` → `feedback_summary = build_isometric_feedback(hold_ms, dict(mistake_frames))` (vd: `"Giữ tư thế trong 12,5 giây. Tư thế ổn định."` hoặc kèm `"Lỗi tư thế: PLANK_HIP_SAG (10 khung hình)."`).

## 3. Ngoài phạm vi

- Không sửa `shared/constants/pose-rules.json` (thuộc `fe-pose-rules-v2` ngay sau module này).
- Không sửa `frontend/` hay `backend/`.
- Không thêm import nặng (`cv2`, `torch`, `ultralytics`) vào cấp module trong `app/video_worker/`.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/coding-standards.md` (§1 ngưỡng file/hàm/complexity)
- `docs/architecture/06-ai-contracts.md` (§3.3)
- `docs/features/ai-video-worker.md` (§2, §6)
- `ai-services/app/video_worker/{rules,geometry,form_check,analyzer,feedback,skeleton}.py`

## 5. Test cases

Mỗi test gắn `@pytest.mark.tc("<ID>")`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| APRV-01 | `validate_pose_rules` | JSON v1 cũ (không có `mode`, `type`) | Validate thành công, mặc định `mode == "reps"`, `check_type == "joint_angle"` |
| APRV-02 | `validate_pose_rules` | Rule `segment_tilt` hợp lệ và sai (`axis` lạ, `segment` != 2 khớp, `max_deg > 90`, cả hai cận `null`) | Hợp lệ pass; các trường hợp sai ném `PoseRulesError` đúng `path` |
| APRV-03 | `validate_pose_rules` | Rule `x_alignment` & `knee_valgus` hợp lệ và sai (`max_ratio <= 0`, `min_ratio <= 0` / `> 2`, thiếu `points`) | Hợp lệ pass; sai ném `PoseRulesError` đúng `path` |
| APRV-04 | `validate_pose_rules` | Rule `mode: "isometric"` hợp lệ (`rep: null`, có `hold_joint`, phase `"hold"`) và sai (thiếu `hold_joint`, `mode` lạ) | Hợp lệ pass; sai ném `PoseRulesError` đúng `path` |
| APRV-05 | `measure_segment_tilt` | Đoạn thẳng đứng `(0, 0)→(0, 100)`, nghiêng 45° `(0, 0)→(100, 100)`, nằm ngang `(0, 0)→(100, 0)` trên cả trục `vertical` và `horizontal` | Trả chính xác `0.0 / 45.0 / 90.0` (vertical) và `90.0 / 45.0 / 0.0` (horizontal) |
| APRV-06 | `measure_segment_tilt` | Điểm thiếu độ tin cậy `< min_visibility` hoặc hai điểm trùng nhau | Trả `None` |
| APRV-07 | `measure_x_alignment` | Cổ tay lệch ngang 60px so với vai, chiều dài thân 100px vs lệch 10px | Trả `0.6` và `0.1`; trả `None` nếu thiếu vai/hông hoặc `torso_len == 0` |
| APRV-08 | `measure_knee_valgus` | Khoảng cách 2 gối = 50px, 2 hông = 100px (chụm gối `0.5`) vs 2 gối = 110px (`1.1`) | Trả `0.5` và `1.1`; trả `None` nếu 1 trong 4 khớp `< min_visibility` |
| APRV-09 | `evaluate_checks` | Đánh giá đồng thời `joint_angle`, `segment_tilt`, `x_alignment`, `knee_valgus` trong đúng `phases` và ngoài `phases` | Chỉ báo vi phạm cho luật vượt cận nghiêm ngặt và đúng pha; bằng ngưỡng không báo |
| APRV-10 | `PoseAnalyzer` (`mode="isometric"`) | Chuỗi Plank 30 khung ở 10fps (3 giây): 24 khung thẳng + 6 khung võng hông (`PLANK_HIP_SAG`) | `rep_events == []`, `measured_frames == 30`, `correct_form_pct == 80.0`, `overall_score == 80.0`, `feedback_summary` có thời gian giữ `3,0 giây` và `PLANK_HIP_SAG` |
| APRV-11 | `PoseAnalyzer` (`mode="isometric"` + `PoseStabilizer`) | Chuỗi Plank 30fps có 1 khung võng hông ảo xen giữa 60 khung chuẩn | Debounce loại lỗi 1 khung, `correct_form_pct == 100.0` |
| APRV-12 | `PoseAnalyzer` (`mode="reps"` + v2 checks) | Chuỗi Deadlift / OHP với check `x_alignment` (`OHP_BAR_FORWARD`) | Đếm đúng rep, ghi nhận vi phạm `OHP_BAR_FORWARD` khi cổ tay lệch vượt `max_ratio` |
| APRV-13 | `skeleton_segments` với v2 violation | Vi phạm từ `segment_tilt` / `x_alignment` / `knee_valgus` đi qua `skeleton_segments` | Không crash, tô đỏ đúng cạnh liên quan tới khớp vi phạm |
| APRV-14 | Tương thích ngược & AVW-01 | Toàn bộ suite `ai-services/tests/` hiện có (kể cả AST test `AVW-17 (e)` và `AVW-01` superset check) | 100% pass, không import thư viện nặng ở cấp module |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

- Giữ `rules.py`, `geometry.py`, `form_check.py`, `analyzer.py` đều `<= 300` dòng (nếu file nào chạm ngưỡng 300 dòng, tách helper sang file mới gọn gàng như `rules_schema.py` hoặc `geometry_v2.py` — nhớ KHÔNG import thư viện nặng ở cấp module!).
- `AVW-01` chỉ đổi khẳng định danh sách cứng `sorted(rules.exercises) == SIX_SLUGS` sang `set(SIX_SLUGS) <= set(rules.exercises)` và duyệt động theo `rules.exercises`, giữ nguyên toàn bộ test kiểm tra chi tiết từng trường.
