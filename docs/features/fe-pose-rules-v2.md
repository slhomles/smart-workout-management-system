---
module: fe-pose-rules-v2
branch: feat/add-fe-pose-rules-v2
commit_scope: fe-pose-rules-v2
owner: member2
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE Pose Rules v2 & 15-Exercise Catalog Expansion

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Đồng bộ bộ luật tư thế v2 (`segment_tilt`, `x_alignment`, `knee_valgus`, `mode: "isometric"`) sang `frontend/src/utils/pose/` và `fe-ai-trainer` khớp 100% với `ai-pose-rules-v2`, đồng thời mở rộng `shared/constants/pose-rules.json` từ **6 bài → 15 bài** (phủ 100% các bài `supports_ai_tracking = true` trong `database/postgresql/seeds/03_exercises.sql` cộng `walking-lunge`) và bổ sung luật bắt lỗi thật cho Deadlift, Overhead Press, Goblet Squat, Romanian Deadlift, Barbell/Dumbbell Row, Pull-up và Plank. Thuộc chức năng 5 và chức năng 6.

## 2. Phạm vi

Module phụ thuộc `fe-camera-framing` và `ai-pose-rules-v2` (đã vào `main` trước khi chạy). Không thêm thư viện ngoài, không sửa file core trong `targets.py`, không sửa `backend/`.

### 2.1. File thêm / sửa

| File | Hành động | Mô tả |
|---|---|---|
| `shared/constants/pose-rules.json` | Mở rộng | Giữ `"version": 1`, `"min_visibility": 0.5`; giữ 6 bài cũ (thêm `DEADLIFT_BAR_DRIFT` cho `conventional-deadlift` và `OHP_BAR_FORWARD` cho `overhead-press`), bổ sung thêm **9 bài mới** (tổng **15 bài**) theo bảng mục 2.2 |
| `frontend/src/types/pose.ts` | Mở rộng | Thêm `ExerciseMode` (`'reps' \| 'isometric'`), `CheckType` (`'joint_angle' \| 'segment_tilt' \| 'x_alignment' \| 'knee_valgus'`), `TiltAxis` (`'vertical' \| 'horizontal'`), `Phase` thêm `'hold'`, cập nhật `FormCheck` & `ExerciseRule` tương thích ngược |
| `frontend/src/utils/pose/rules-validate.ts` | Mở rộng | Validate đủ 4 kiểu check & `mode: 'isometric'` khớp 100% quy tắc của `ai-pose-rules-v2` |
| `frontend/src/utils/pose/landmarks.ts` (hoặc `geometry-v2.ts`) | Mở rộng | Thêm `measureSegmentTilt`, `measureXAlignment`, `measureKneeValgus` khớp công thức Python `ai-pose-rules-v2` |
| `frontend/src/utils/pose/check.ts` | Mở rộng | `evaluateChecks` & `checkPose` hỗ trợ đủ 4 kiểu check (`joint_angle`, `segment_tilt`, `x_alignment`, `knee_valgus`) |
| `frontend/src/utils/pose/index.ts` | Mở rộng | Export các hàm & kiểu mới |
| `frontend/src/screens/ai-trainer/alignment.ts`, `framing.ts`, `pose-session.ts` | Mở rộng | Hỗ trợ `rule.mode === 'isometric'` (kiểm `hold_joint` khi căn chỉnh, chấm `checks` ở pha `'hold'`, trả `rep_count: 0`, `rep_events: []`, `correct_form_pct` theo khung giữ) |
| `frontend/__tests__/fe-pose-rules.test.ts` | Cập nhật | Cập nhật danh sách 15 slug & mã lỗi tương ứng cho `POSE-04` (giữ nguyên toàn bộ ràng buộc kiểm định) |
| `frontend/__tests__/fe-pose-rules-v2.test.ts` | Tạo mới | Unit test phủ toàn bộ `FPRV-01`..`FPRV-15` |

### 2.2. Bảng 15 bài tập bắt buộc trong `shared/constants/pose-rules.json`

Mọi `mistake_code` và `partial_mistake_code` đều đối chiếu 1-1 với `database/postgresql/seeds/03_exercises.sql` (không tự bịa mã lỗi mới):

| # | Slug | `mode` | `view` | Khớp rep / `hold_joint` (`start` · `first_phase`) | `checks` (mã lỗi · kiểu) |
|---|---|---|---|---|---|
| 1 | `barbell-back-squat` | `reps` | `side` | `hip,knee,ankle` (`extended` · `eccentric` · `SQUAT_SHALLOW_DEPTH`) | `SQUAT_BACK_ROUNDING` (`joint_angle`) |
| 2 | `conventional-deadlift` | `reps` | `side` | `shoulder,hip,knee` (`flexed` · `concentric`) | `DEADLIFT_BAR_DRIFT` (`x_alignment`, `points: ["wrist", "ankle"]`, `max_ratio: 0.45`, phases `concentric,top,eccentric`, `warning`) |
| 3 | `push-up` | `reps` | `side` | `shoulder,elbow,wrist` (`extended` · `eccentric` · `PUSHUP_PARTIAL_ROM`, `extended_deg: 150`) | `PUSHUP_HIP_SAG` (`joint_angle`) |
| 4 | `barbell-curl` | `reps` | `side` | `shoulder,elbow,wrist` (`extended` · `concentric`) | `CURL_ELBOW_DRIFT` (`joint_angle`), `CURL_BODY_SWING` (`joint_angle`) |
| 5 | `overhead-press` | `reps` | `side` | `shoulder,elbow,wrist` (`flexed` · `concentric`) | `OHP_LUMBAR_ARCH` (`joint_angle`), `OHP_BAR_FORWARD` (`x_alignment`, `points: ["wrist", "shoulder"]`, `max_ratio: 0.40`, phases `concentric,top`, `warning`) |
| 6 | `walking-lunge` | `reps` | `side` | `hip,knee,ankle` (`extended` · `eccentric`) | `[]` |
| 7 | `goblet-squat` | `reps` | `side` | `hip,knee,ankle` (`extended` · `eccentric` · `90/130/160`) | `GOBLET_TORSO_LEAN` (`segment_tilt`, `segment: ["hip", "shoulder"]`, `axis: "vertical"`, `max_deg: 45`, phases `eccentric,bottom,concentric`, `warning`) |
| 8 | `bulgarian-split-squat` | `reps` | `side` | `hip,knee,ankle` (`extended` · `eccentric` · `95/130/160`) | `[]` |
| 9 | `romanian-deadlift` | `reps` | `side` | `shoulder,hip,knee` (`extended` · `eccentric` · `105/135/165`) | `RDL_KNEE_BEND` (`joint_angle`, `joint: ["hip", "knee", "ankle"]`, `min_deg: 140`, phases `eccentric,bottom,concentric`, `warning`) |
| 10 | `barbell-bench-press` | `reps` | `side` | `shoulder,elbow,wrist` (`extended` · `eccentric` · `85/125/160`) | `[]` |
| 11 | `dumbbell-bench-press` | `reps` | `side` | `shoulder,elbow,wrist` (`extended` · `eccentric` · `85/125/160`) | `[]` |
| 12 | `dumbbell-row` | `reps` | `side` | `shoulder,elbow,wrist` (`extended` · `concentric` · `85/120/155`) | `DB_ROW_ROUNDED_BACK` (`segment_tilt`, `segment: ["hip", "shoulder"]`, `axis: "horizontal"`, `max_deg: 55`, phases `concentric,top,eccentric`, `warning`) |
| 13 | `barbell-row` | `reps` | `side` | `shoulder,elbow,wrist` (`extended` · `concentric` · `85/120/155`) | `BB_ROW_BODY_ENGLISH` (`segment_tilt`, `segment: ["hip", "shoulder"]`, `axis: "horizontal"`, `max_deg: 60`, phases `concentric,top,eccentric`, `warning`) |
| 14 | `pull-up` | `reps` | `side` | `shoulder,elbow,wrist` (`extended` · `concentric` · `75/115/155` · `PULLUP_PARTIAL_ROM`) | `PULLUP_KIPPING` (`joint_angle`, `joint: ["shoulder", "hip", "knee"]`, `min_deg: 150`, phases `concentric,top,eccentric`, `warning`) |
| 15 | `plank` | `isometric` | `side` | `hold_joint: ["shoulder", "hip", "ankle"]`, `rep: null` | `PLANK_HIP_SAG` (`joint_angle`, `joint: ["shoulder", "hip", "ankle"]`, `min_deg: 160`, phases `hold`, `warning`), `PLANK_HIP_PIKE` (`segment_tilt`, `segment: ["shoulder", "hip"]`, `axis: "horizontal"`, `max_deg: 25`, phases `hold`, `warning`) |

Mỗi bài mới PHẢI có `source` ghi rõ nguồn kỹ thuật (ExRx + seed `03_exercises.sql`, không ghi chung chung).

## 3. Ngoài phạm vi

- Không sửa code Python trong `ai-services/` (đã cài xong và kiểm chứng ở module `ai-pose-rules-v2`).
- Không sửa database seed/migration hay `backend/`.
- Không thêm thư viện vào `frontend/package.json`.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/frontend-standards.md` (§5 quy chuẩn hàm/file, §6 kiểm thử)
- `docs/features/ai-pose-rules-v2.md` (đặc tả chuẩn dùng chung cho v2 schema & công thức đo)
- `docs/features/fe-pose-logic.md` (§2.3, §2.4, §2.6)
- `database/postgresql/seeds/03_exercises.sql` (đối chiếu slug và `exercise_mistakes.code`)

## 5. Test cases

Mỗi test phải bắt đầu tên bằng ID tương ứng (`it('FPRV-01 ...')`).

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FPRV-01 | `POSE_RULES` (file thật) | Đọc `shared/constants/pose-rules.json` thật qua `validatePoseRules` | Hợp lệ, `version === 1`, có đủ đúng 15 slug theo bảng mục 2.2, mọi bài có `source` không rỗng |
| FPRV-02 | `POSE_RULES` (file thật) | Đối chiếu mọi `mistake_code` và `partial_mistake_code` của 15 bài | 100% mã lỗi nằm trong danh sách `catalog.exercise_mistakes` của đúng bài đó trong `03_exercises.sql` |
| FPRV-03 | `canUseAiTrainer` | Kiểm tra tất cả 14 bài `supports_ai_tracking: true` của `03_exercises.sql` | Mọi bài đều trả `true` (không còn bài nào bật AI trong DB mà bị ẩn nút AI trên app) |
| FPRV-04 | `validatePoseRules` | JSON v1 tối giản (không có `mode`, không có `type`) | Validate hợp lệ, giữ tương thích ngược hoàn toàn |
| FPRV-05 | `validatePoseRules` | Lỗi schema v2: `segment_tilt` `axis` lạ / `max_deg > 90`; `x_alignment` `max_ratio <= 0`; `knee_valgus` `min_ratio > 2`; `isometric` thiếu `hold_joint` | Mỗi ca ném `PoseRulesError` với `path` chính xác |
| FPRV-06 | `measureSegmentTilt` | Đoạn thẳng đứng, nghiêng 45°, nằm ngang trên cả `vertical` và `horizontal`; và ca thiếu visibility | Trả `0 / 45 / 90` (vertical), `90 / 45 / 0` (horizontal), trả `null` khi thiếu visibility hoặc 2 điểm trùng |
| FPRV-07 | `measureXAlignment` | Cổ tay lệch ngang 60px (torso 100px) vs 10px; và ca `torso === 0` | Trả `0.6`, `0.1`, và `null` khi `torso === 0` hoặc thiếu khớp |
| FPRV-08 | `measureKneeValgus` | Khoảng cách 2 gối / 2 hông = `0.5` vs `1.1`; và ca thiếu 1 trong 4 khớp | Trả `0.5`, `1.1`, và `null` khi thiếu khớp |
| FPRV-09 | `checkPose` & `evaluateChecks` | Đánh giá đủ 4 kiểu check (`joint_angle`, `segment_tilt`, `x_alignment`, `knee_valgus`) đúng pha & sai pha | Chỉ báo lỗi khi vượt ngưỡng nghiêm ngặt và đúng pha |
| FPRV-10 | `isBodyInFrame` & `evaluateFraming` (`plank`) | Rule `plank` (`mode: 'isometric'`, `rep: null`, `hold_joint`) đủ khớp vs thiếu khớp mắt cá | Đủ khớp trả `true` / `is_ready: true`; thiếu khớp trả `false` / `low_visibility` (không crash vì `rep === null`) |
| FPRV-11 | `createPoseSession` (`plank` isometric) | Chuỗi 10 khung Plank: 8 khung thẳng + 2 khung võng hông (`PLANK_HIP_SAG`) | `rep_count === 0`, `rep_events === []`, `evaluated_frames === 10`, `violating_frames === 2`, `correct_form_pct === 80`, ghi nhận 1 issue `PLANK_HIP_SAG` (`rep_no: null`) |
| FPRV-12 | `createPoseSession` (`plank` + `PLANK_HIP_PIKE`) | Khung Plank đẩy hông cao làm đoạn `shoulder-hip` nghiêng `35° > 25°` so với phương ngang | Báo đúng vi phạm `PLANK_HIP_PIKE` |
| FPRV-13 | `createPoseSession` (`overhead-press` + `OHP_BAR_FORWARD`) | Chuỗi 1 rep OHP có cổ tay đẩy lệch ra trước `ratio = 0.55 > 0.40` ở pha `concentric` | Đếm đúng 1 rep và ghi nhận issue `OHP_BAR_FORWARD` |
| FPRV-14 | `createPoseSession` (`goblet-squat` + `GOBLET_TORSO_LEAN`) | Chuỗi 1 rep Goblet Squat có thân nghiêng `55° > 45°` so với phương đứng ở pha `bottom` | Đếm đúng 1 rep và ghi nhận issue `GOBLET_TORSO_LEAN` |
| FPRV-15 | Tương thích ngược toàn bộ `frontend/` | Toàn bộ test `fe-pose-*` và `fe-ai-trainer-*` | Pass 100%, không lỗi TypeScript hay ESLint |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

- Công thức `measureSegmentTilt`, `measureXAlignment`, `measureKneeValgus` PHẢI trùng kết quả làm tròn 2 chữ số (half-up) với bản Python trong `ai-services/app/video_worker/geometry.py` (từ module `ai-pose-rules-v2`).
- Giữ mọi file code `<= 300` dòng (tách `geometry-v2.ts` / `rules-validate-v2.ts` nếu cần).
- Giữ nguyên `push-up.rep.extended_deg = 150` đã được hiệu chỉnh từ video thật.
