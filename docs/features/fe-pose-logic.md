---
module: fe-pose-logic
branch: feat/add-pose-rep-logic
commit_scope: fe-pose-logic
owner: phuc
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE logic tư thế & đếm rep (TypeScript thuần)

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module này dựng phần **logic thuần** (không giao diện, không camera, không gọi API) cho chức năng 5 "Chỉnh tư thế luyện tập", Option 1A, và cho phần đếm rep/đo tempo trên điện thoại của chức năng 6 trong "Mô tả dự án":
- Tính góc giữa 3 điểm khớp. Mô tả dự án §5: "Thuật toán Heuristic tính góc giữa 3 điểm (Vai-Hông-Gối) trên tọa độ 2D/3D".
- Kiểm luật tư thế theo bảng ngưỡng của từng bài. Vi phạm thì trả mã lỗi `catalog.exercise_mistakes.code` để màn camera tô đỏ đoạn khung xương tương ứng.
- Máy trạng thái (FSM) đếm rep. Mô tả §6: "Chuyển đổi trạng thái UP -> DOWN -> UP dựa trên sự thay đổi góc của khớp so với ngưỡng". Đo tempo bằng hiệu số timestamp giữa các lần chuyển trạng thái, cho ra đúng shape `RepEventInput` của backend.
- Tổng hợp tempo theo đúng công thức view `training.v_set_tempo`, và tính % đúng form (`ai.pose_analyses.correct_form_pct`).
- `hasAiRules(slug)`: cho biết bài có luật tư thế hay không. Nút AI chỉ hiện khi bài vừa có `supports_ai_tracking` vừa có luật (`frontend-standards.md` §8.3).

Bảng ngưỡng nằm ở `shared/constants/pose-rules.json`, **dùng chung** với worker video Python (`06-ai-contracts.md` §3.3: "Luật tư thế và FSM đếm rep dùng **cùng ngưỡng** với bản trên điện thoại (module `fe-pose-logic`)"). Vì vậy JSON và thuật toán FSM ở mục 2 là hợp đồng mà module `ai-video-worker` sẽ làm theo.

Module sau dùng lại: `fe-ai-trainer` (camera + MediaPipe) và `ai-video-worker` (đọc cùng JSON).

Hiện trạng code (từ `fe-core` PR #28, `fe-auth`):
- `src/utils/` đã có `format.ts`, `units.ts`, `validation.ts`, `device.ts`; `src/types/` đã có `auth.ts`, `page.ts`, `profile.ts`.
- **Chưa có** `src/utils/pose/`, `src/types/pose.ts`.
- `shared/constants/` chỉ có `.gitkeep`. Chưa có `frontend/metro.config.js`.

## 2. Phạm vi

### 2.1. Màn hình

**Không có màn hình**, không thêm route trong `src/app/`, không gọi endpoint backend nào. Bảng màn hình của `frontend-standards.md` §8.3 không áp dụng cho module này; màn "Camera AI cho một bài" thuộc `fe-ai-trainer`.

### 2.2. File được thêm/sửa

| File | Nội dung |
|---|---|
| `shared/constants/pose-rules.json` (mới) | Bảng luật theo slug (mục 2.3) |
| `frontend/metro.config.js` (mới) | `getDefaultConfig(__dirname)` của `expo/metro-config`, thêm `path.resolve(__dirname, '../shared')` vào `watchFolders` để Metro bundle được JSON nằm ngoài `frontend/` |
| `frontend/src/types/pose.ts` (mới) | Các kiểu ở mục 2.4 |
| `frontend/src/utils/pose/angle.ts` | `angleDeg` |
| `frontend/src/utils/pose/landmarks.ts` | `LANDMARK_INDEX`, `toPixelLandmarks`, `pickSide`, `measureJoint` |
| `frontend/src/utils/pose/rules.ts` | `PoseRulesError`, `validatePoseRules`, `POSE_RULES`, `AI_RULE_SLUGS`, `hasAiRules`, `getPoseRules`, `canUseAiTrainer` |
| `frontend/src/utils/pose/check.ts` | `checkPose` |
| `frontend/src/utils/pose/rep-counter.ts` (có thể tách file con) | `createRepCounter`, `phaseOf` |
| `frontend/src/utils/pose/tempo.ts` | `summarizeTempo`, `correctFormPct` |
| `frontend/src/utils/pose/index.ts` | Re-export mọi thứ ở trên. Test import từ `@/utils/pose` |
| `frontend/__tests__/fe-pose-*.test.ts` | Test jest |

`rules.ts` import JSON bằng đường dẫn tương đối `../../../../shared/constants/pose-rules.json`, rồi gọi `validatePoseRules` **một lần** lúc nạp module để ra `POSE_RULES`. KHÔNG chép JSON vào `frontend/`, vì chỉ có một nguồn sự thật.

### 2.3. Định dạng `shared/constants/pose-rules.json`

Định dạng này trung lập ngôn ngữ, để worker Python đọc được nguyên văn.
- Góc tính bằng **độ**, thuộc [0, 180]. Thời gian tính bằng mili giây.
- Key snake_case. Key lạ được bỏ qua.

```json
{
  "version": 1,
  "min_visibility": 0.5,
  "exercises": {
    "barbell-back-squat": {
      "source": "<nguồn của các ngưỡng: tài liệu/URL cụ thể>",
      "view": "side",
      "rep": {
        "joint": ["hip", "knee", "ankle"],
        "start": "extended",
        "first_phase": "eccentric",
        "extended_deg": 0,
        "flexed_deg": 0,
        "partial_deg": 0,
        "partial_mistake_code": "SQUAT_SHALLOW_DEPTH"
      },
      "checks": [
        { "mistake_code": "SQUAT_BACK_ROUNDING", "joint": ["shoulder", "hip", "knee"],
          "min_deg": 0, "max_deg": null, "phases": ["eccentric", "bottom", "concentric"], "severity": "critical" }
      ]
    }
  }
}
```

(Số `0` ở trên chỉ là chỗ trống. Giá trị thật do agent đặt kèm `source`, xem mục 6 ý 4.)

Quy tắc hợp lệ, do `validatePoseRules` kiểm. Sai thì ném `PoseRulesError` có `path` đúng như cột 3:

| Field | Quy tắc | `path` khi sai |
|---|---|---|
| (gốc) | object (không phải `null`, không phải mảng) | `""` |
| `version` | đúng `1` | `version` |
| `min_visibility` | số trong (0, 1] | `min_visibility` |
| `exercises` | object | `exercises` |
| key slug | khớp `^[a-z0-9]+(-[a-z0-9]+)*$` (giống `catalog.exercises.slug`) | `exercises.<slug>` |
| `source` | chuỗi, không rỗng sau `trim()` | `exercises.<slug>.source` |
| `view` | `"side"` hoặc `"front"` | `exercises.<slug>.view` |
| `rep.joint`, `checks[i].joint` | mảng đúng 3 phần tử, mỗi phần tử thuộc `JointName` = `shoulder`, `elbow`, `wrist`, `hip`, `knee`, `ankle`. Góc đo tại phần tử **giữa** | `exercises.<slug>.rep.joint` / `exercises.<slug>.checks.<i>.joint` |
| `rep.start` | `"extended"` hoặc `"flexed"` | `exercises.<slug>.rep.start` |
| `rep.first_phase` | `"eccentric"` hoặc `"concentric"` | `exercises.<slug>.rep.first_phase` |
| `rep.extended_deg`, `rep.flexed_deg`, `rep.partial_deg` | số hữu hạn trong [0, 180] | `exercises.<slug>.rep.<field>` |
| thứ tự ngưỡng | `flexed_deg < partial_deg < extended_deg`. Vi phạm `flexed_deg < extended_deg` thì báo ở `flexed_deg`; vi phạm phần còn lại thì báo ở `partial_deg` | `exercises.<slug>.rep.flexed_deg` / `…rep.partial_deg` |
| `rep.partial_mistake_code`, `checks[i].mistake_code` | chuỗi khớp `^[A-Z][A-Z0-9_]*$` (giống `ck_exercise_mistakes_code_format`). Riêng `partial_mistake_code` được là `null` | `exercises.<slug>.rep.partial_mistake_code` / `exercises.<slug>.checks.<i>.mistake_code` |
| `checks` | mảng (được rỗng) | `exercises.<slug>.checks` |
| `checks[i].min_deg`, `max_deg` | số trong [0, 180] hoặc `null`; không được cả hai cùng `null` | `exercises.<slug>.checks.<i>.min_deg` / `.max_deg`; cả hai `null` thì `exercises.<slug>.checks.<i>` |
| | `min_deg ≤ max_deg` khi cả hai là số | `exercises.<slug>.checks.<i>.min_deg` |
| `checks[i].phases` | mảng không rỗng, phần tử thuộc `Phase` = `eccentric`, `bottom`, `concentric`, `top` | `exercises.<slug>.checks.<i>.phases` |
| `checks[i].severity` | `info`, `warning` hoặc `critical` (enum `IssueSeverity`, `backend/app/models/enums.py`) | `exercises.<slug>.checks.<i>.severity` |

`validatePoseRules(raw)` trả về chính dữ liệu đã có kiểu, không biến đổi gì: kết quả `toEqual(raw)`.

**Nội dung bắt buộc của file thật.** Đúng 6 slug, lấy theo `catalog.exercises.slug` trong seed. Số ngưỡng do agent chọn (mục 6 ý 4). Cấu trúc thì phải đúng bảng sau:

| Slug (seed) | `view` | `rep.joint` | `start` | `first_phase` | `partial_mistake_code` | `checks` (mã · joint · cận · phases · severity) |
|---|---|---|---|---|---|---|
| `barbell-back-squat` (`03_exercises.sql`) | side | hip, knee, ankle | extended | eccentric | `SQUAT_SHALLOW_DEPTH` | `SQUAT_BACK_ROUNDING` · shoulder, hip, knee · `min_deg` (số), `max_deg` null · eccentric, bottom, concentric · critical |
| `conventional-deadlift` | side | shoulder, hip, knee | flexed | concentric | `null` | `[]` |
| `push-up` | side | shoulder, elbow, wrist | extended | eccentric | `PUSHUP_PARTIAL_ROM` | `PUSHUP_HIP_SAG` · shoulder, hip, ankle · `min_deg` · eccentric, bottom, concentric, top · warning |
| `barbell-curl` | side | shoulder, elbow, wrist | extended | concentric | `null` | `CURL_ELBOW_DRIFT` · hip, shoulder, elbow · `max_deg` (số), `min_deg` null · concentric, top, eccentric · warning; `CURL_BODY_SWING` · shoulder, hip, knee · `min_deg` · eccentric, bottom, concentric, top · warning |
| `overhead-press` | side | shoulder, elbow, wrist | flexed | concentric | `null` | `OHP_LUMBAR_ARCH` · shoulder, hip, knee · `min_deg` · concentric, top, eccentric · warning |
| `walking-lunge` (`04_exercises_more.sql`) | side | hip, knee, ankle | extended | eccentric | `null` | `[]` |

### 2.4. Kiểu (`src/types/pose.ts`) và hàm

Kiểu (snake_case như JSON và backend):
- `JointName`, `Phase`, `Severity` theo mục 2.3. `Side` = `'left' | 'right'`.
- `RepState` = `'idle' | 'at_start' | 'moving_out' | 'at_end' | 'moving_back'`.
- `Landmark` = `{ x: number; y: number; z?: number; visibility?: number }`. `Point` = `{ x: number; y: number; z?: number }`.
- `RepRule`, `FormCheck`, `ExerciseRule`, `PoseRulesFile` khớp mục 2.3.
- `RepSample` = `{ t_ms: number; angle_deg: number | null }`.
- `RepEvent` khớp đúng `RepEventInput` (`backend/app/schemas/workout.py`): `rep_no`, `start_offset_ms`, `eccentric_ms`, `pause_bottom_ms`, `concentric_ms`, `pause_top_ms`, `min_joint_angle_deg`, `max_joint_angle_deg`, `is_full_rom`.
- `RepUpdate` = `{ state: RepState; phase: Phase | null; rep_count: number; completed_rep: RepEvent | null; partial_mistake_code: string | null }`.
- `TempoSummary` khớp `SetTempoSchema`: `rep_count`, `avg_eccentric_ms`, `avg_pause_bottom_ms`, `avg_concentric_ms`, `avg_pause_top_ms`, `time_under_tension_ms`, `full_rom_pct`.
- `PoseViolation` = `{ mistake_code: string; severity: Severity; joint: [JointName, JointName, JointName]; side: Side; measured_angle_deg: number }`.

Hàm (tên cố định để test thống nhất):

| Hàm | Hành vi |
|---|---|
| `angleDeg(a, b, c, opts?: { use3d?: boolean })` | Góc tại `b` giữa hai vector `b→a` và `b→c`, tính bằng độ trong [0, 180], **làm tròn 2 chữ số thập phân**. Mặc định chỉ dùng `x`, `y`. `use3d: true` thì dùng cả `z`; khi đó điểm nào thiếu `z` thì trả `null`. Vector có độ dài 0, hoặc toạ độ `NaN`/`±Infinity`, thì trả `null`. Cosin bị kẹp vào [-1, 1] để không ra `NaN` |
| `LANDMARK_INDEX` | Chỉ số MediaPipe Pose (33 landmark): `shoulder {left:11,right:12}`, `elbow {13,14}`, `wrist {15,16}`, `hip {23,24}`, `knee {25,26}`, `ankle {27,28}` |
| `toPixelLandmarks(landmarks, width, height)` | Trả mảng mới với `x*width`, `y*height`, `z*width` (nếu có `z`); giữ `visibility`. `width`/`height` không phải số hữu hạn > 0 thì ném `RangeError` |
| `pickSide(landmarks, joint, minVisibility)` | Điểm của mỗi bên = `visibility` nhỏ nhất của 3 landmark bên đó (thiếu `visibility` thì coi là 1). Bên có landmark thiếu (ngoài mảng) hoặc `x`/`y` không hữu hạn thì bị loại. Chọn bên có điểm cao hơn; bằng nhau thì chọn `left`. Điểm tốt nhất `< minVisibility` thì trả `null` (bằng thì nhận) |
| `measureJoint(landmarks, joint, minVisibility)` | `{ side, angle_deg }` dùng `pickSide` và `angleDeg` 2D. Không chọn được bên hoặc góc là `null` thì trả `null` |
| `validatePoseRules(raw: unknown)` | Mục 2.3. `PoseRulesError extends Error` có thuộc tính `path: string`; `message` chứa `path` |
| `POSE_RULES`, `AI_RULE_SLUGS` | Dữ liệu đã validate; mảng slug sắp theo bảng chữ cái |
| `hasAiRules(slug)` | `true` khi và chỉ khi `slug` là **own key** của `POSE_RULES.exercises`, so khớp chính xác (không trim, không đổi hoa thường; dùng `Object.hasOwn`) |
| `getPoseRules(slug)` | `ExerciseRule` hoặc `null` (cùng điều kiện với `hasAiRules`) |
| `canUseAiTrainer({ slug, supports_ai_tracking })` | `supports_ai_tracking && hasAiRules(slug)` (`frontend-standards.md` §8.3) |
| `checkPose(rule: ExerciseRule, landmarks, phase: Phase \| null, minVisibility = POSE_RULES.min_visibility)` | Với mỗi `checks[i]` theo đúng thứ tự (mục 2.6) |
| `phaseOf(state, rep: RepRule)` | Mục 2.5 |
| `createRepCounter(rep: RepRule)` | Trả `{ update(sample: RepSample): RepUpdate; getReps(): RepEvent[]; reset(): void }`. Mục 2.5 |
| `summarizeTempo(reps)` | Mục 2.7 |
| `correctFormPct(evaluatedFrames, violatingFrames)` | Mục 2.7 |

### 2.5. FSM đếm rep (`createRepCounter`)

**Vùng.** Gọi S là vùng vị trí bắt đầu, O là vùng vị trí đối diện.
- `start = "extended"`: S là `angle ≥ extended_deg`, O là `angle ≤ flexed_deg`. "Vượt partial" nghĩa là `angle ≤ partial_deg`.
- `start = "flexed"`: S là `angle ≤ flexed_deg`, O là `angle ≥ extended_deg`. "Vượt partial" nghĩa là `angle ≥ partial_deg`.
- Bằng ngưỡng thì tính là ở trong vùng. Khoảng giữa S và O là vùng chuyển, tạo trễ (hysteresis) để không đếm nhiễu.

**Mẫu hợp lệ.** Mẫu bị bỏ qua (trạng thái, mốc thời gian và kết quả không đổi; `completed_rep: null`) khi:
- `angle_deg` là `null`, `NaN`, `±Infinity` hoặc nằm ngoài [0, 180];
- `t_ms` không hữu hạn, hoặc `t_ms` nhỏ hơn `t_ms` của mẫu hợp lệ trước đó. `t_ms` bằng nhau thì vẫn nhận.

`t0` là `t_ms` của mẫu hợp lệ đầu tiên sau khi tạo counter hoặc sau `reset()`.

**Chuyển trạng thái.** Mỗi mốc thời gian là `t_ms` của mẫu gây ra chuyển trạng thái; không nội suy.
1. `idle` sang `at_start` khi mẫu ở S. Mẫu ở vùng chuyển hoặc ở O thì vẫn `idle`.
2. `at_start` rời S:
   - vào vùng chuyển thì sang `moving_out`, ghi `leaveS`;
   - vào thẳng O trong một mẫu thì sang `at_end` với `leaveS = enterO = t`.
3. `moving_out` có ba khả năng:
   - vào O thì sang `at_end`, ghi `enterO`;
   - quay về S mà chưa vào O:
     - nếu trong lúc ra **đã vượt partial**: tính một **rep thiếu biên độ**, rồi về `at_start`;
     - nếu chưa vượt partial: coi là nhiễu, về `at_start`, không đếm. Lần rời S sau sẽ ghi đè `leaveS`.
4. `at_end` rời O:
   - vào vùng chuyển thì sang `moving_back`, ghi `leaveO`;
   - vào thẳng S trong một mẫu thì hoàn tất rep với `leaveO = enterS = t`.
5. `moving_back` có hai khả năng:
   - quay lại O thì về `at_end`. `enterO` giữ nguyên; `leaveO` sẽ được ghi lại ở lần rời O sau cùng;
   - vào S thì hoàn tất **rep đủ biên độ**, ghi `enterS`, về `at_start`.

**Rep đủ biên độ** (`is_full_rom: true`):
- `phase1 = enterO − leaveS`, `pauseO = leaveO − enterO`, `phase2 = enterS − leaveO`.
- `start_offset_ms = leaveS − t0`.
- `min_joint_angle_deg`/`max_joint_angle_deg` là min/max của các mẫu hợp lệ có `leaveS ≤ t_ms ≤ enterS`, tính cả mẫu gây rời S và mẫu gây vào S.

**Rep thiếu biên độ** (`is_full_rom: false`):
- `tTurn` là `t_ms` của mẫu đầu tiên có góc cực trị: nhỏ nhất nếu `start = extended`, lớn nhất nếu `start = flexed`.
- `phase1 = tTurn − leaveS`, `pauseO = 0`, `phase2 = enterS − tTurn`.
- `RepUpdate.partial_mistake_code` = `rep.partial_mistake_code`, chỉ ở lần `update` hoàn tất rep đó. Các lần khác là `null`.

**Gán trường `RepEvent`:**
- `first_phase = eccentric`: `eccentric_ms = phase1`, `pause_bottom_ms = pauseO`, `concentric_ms = phase2`, `pause_top_ms = pauseS`.
- `first_phase = concentric`: `concentric_ms = phase1`, `pause_top_ms = pauseO`, `eccentric_ms = phase2`, `pause_bottom_ms = pauseS`.
- `pauseS` của rep n là `leaveS(n+1) − enterS(n)`. Rep cuối cùng có `pauseS = 0` cho tới khi rep sau bắt đầu, tức là `getReps()` cập nhật lại rep trước khi rep kế tiếp **rời S**. Hệ quả: `start_offset(n+1) = start_offset(n) + phase1 + pauseO + phase2 + pauseS(n)`.
- Mọi field `*_ms` qua `Math.round`.
- `rep_no` đánh từ 1, tính chung cả rep đủ và rep thiếu biên độ.
- `completed_rep` ở lần `update` hoàn tất rep có `pauseS = 0`; giá trị cuối cùng đọc qua `getReps()`.

**Kết quả và hàm phụ:**
- `rep_count` = số rep đã ghi nhận.
- `getReps()` trả bản sao danh sách hiện tại.
- `reset()` đưa về `idle`, `rep_count = 0`, xoá `t0` và danh sách rep.
- `phaseOf`: `idle` → `null`; `moving_out` → `first_phase`; `moving_back` → pha còn lại; `at_end` → `bottom` nếu `first_phase = eccentric`, ngược lại `top`; `at_start` → `top` nếu `first_phase = eccentric`, ngược lại `bottom`. `RepUpdate.phase = phaseOf(state, rep)`.
- `createRepCounter` ném `RangeError` khi một ngưỡng nằm ngoài [0, 180] hoặc không hữu hạn, hoặc khi không có `flexed_deg < partial_deg < extended_deg`.

### 2.6. Kiểm luật (`checkPose`)

Với mỗi check:
- `phase` là `null` hoặc không nằm trong `phases` thì bỏ qua.
- Đo bằng `measureJoint(landmarks, check.joint, minVisibility)`. Ra `null` (không thấy khớp) thì **không** tính là vi phạm.
- Vi phạm khi `angle < min_deg` hoặc `angle > max_deg`. So **nghiêm ngặt**: bằng ngưỡng thì không vi phạm.
- Kết quả gồm `PoseViolation` của từng check vi phạm, theo thứ tự `checks`. `measured_angle_deg` là góc đã làm tròn 2 chữ số.

### 2.7. Tempo và % đúng form

`summarizeTempo(reps: RepEvent[]): TempoSummary | null` tính đúng như `training.v_set_tempo` (`database/postgresql/views/02_training.sql`):
- mảng rỗng thì trả `null`;
- `rep_count` = số phần tử;
- `avg_*_ms` = `Math.round(trung bình)`;
- `time_under_tension_ms` = tổng `eccentric_ms + pause_bottom_ms + concentric_ms + pause_top_ms`;
- `full_rom_pct` = `100 × số rep is_full_rom / rep_count`, làm tròn 1 chữ số.

`correctFormPct(evaluatedFrames, violatingFrames): number | null`:
- trả `100 × (evaluated − violating) / evaluated`, làm tròn 2 chữ số (khớp cột `numeric(5,2)` `ai.pose_analyses.correct_form_pct`);
- `evaluated = 0` thì trả `null`;
- tham số không phải số nguyên ≥ 0, hoặc `violating > evaluated`, thì ném `RangeError`.

## 3. Ngoài phạm vi

- Camera, MediaPipe, vẽ khung xương, âm thanh hoặc rung, đếm ngược 3-2-1, màn hình, gọi `/ai/pose-analyses` và `/workout-sessions`: thuộc `fe-ai-trainer`. Thêm thư viện camera hay MediaPipe cũng thuộc module đó.
- Ánh xạ `mistake_code` sang `mistake_id` (lấy từ chi tiết bài tập của backend), gộp lỗi theo rep, tạo `issues[]`: thuộc `fe-ai-trainer`.
- Worker Python (YOLOv8-Pose, keypoint COCO-17) đọc JSON và cài lại FSM: thuộc `ai-video-worker`.
- Các lỗi không đo được bằng góc 3 điểm của 6 khớp chung khi quay ngang: `SQUAT_KNEE_VALGUS`, `SQUAT_HEEL_LIFT`, `DEADLIFT_BACK_ROUNDING`, `DEADLIFT_BAR_DRIFT`, `DEADLIFT_HIPS_RISE_FIRST`, `OHP_BAR_FORWARD`, `LUNGE_KNEE_VALGUS`, `CURL_*` ngoài 2 mã ở mục 2.3. Xem Q3.
- Luật cho các bài khác có `supports_ai_tracking = true` (Q1).
- Sửa seed hoặc DB, sửa file core (`tsconfig.json`, `jest.config.js`, `jest.setup.ts`, `eslint.config.js`, `src/services/api/`, `theme.ts`, layout), thêm thư viện.
- Không có mã `error.code` nào, vì module không gọi API.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/frontend-standards.md` (toàn bộ; đặc biệt §2, §5 về kích thước hàm/file và `standards`, §6 "Logic thuần (tính góc, FSM đếm rep…) PHẢI có unit test cho cả biên và lỗi", §8.3 điều kiện hiện nút AI).
- `AGENT_RESOURCES.md` §0 (quy tắc 3: không bịa số liệu, ghi nguồn), §2 (ExRx cho kinesiology), §4 (ngưỡng góc để trong file config, ghi nguồn khi đặt giá trị; MediaPipe Pose Landmarker có 33 landmark).
- `docs/architecture/06-ai-contracts.md` §1 (chức năng 5 Option 1A và chức năng 6 chạy trên điện thoại), §3.3 (dùng chung ngưỡng với worker qua `shared/constants/pose-rules.json`).
- Mô tả dự án mục 5 (Option 1A) và mục 6 (FSM UP→DOWN→UP, tempo bằng hiệu số timestamp).
- `backend/app/schemas/workout.py` (`RepEventInput`, `SetTempoSchema`), `backend/app/schemas/pose_analysis.py`, `backend/app/models/enums.py` (`IssueSeverity`).
- `database/postgresql/views/02_training.sql` (`training.v_set_tempo`), `database/postgresql/schemas/04_catalog.sql` (`catalog.exercises.slug`, `supports_ai_tracking`, `catalog.exercise_mistakes.code`), `schemas/07_ai.sql` (`correct_form_pct numeric(5,2)`).
- Seed `database/postgresql/seeds/03_exercises.sql`, `04_exercises_more.sql`: slug, `supports_ai_tracking`, mã lỗi.
- Code: `frontend/tsconfig.json` (path `@/*`, `noUncheckedIndexedAccess`), `jest.config.js`, `eslint.config.js` (ngưỡng `max-lines`, `max-params`, `complexity`), `src/utils/format.ts` (văn phong mẫu), `__tests__/fe-auth-utils.test.ts` (mẫu test logic thuần).
- Giao diện: không có màn hình, không cần mở ảnh mẫu.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test jest có ID ở đầu tên (`it('POSE-01 …')`) và mọi test đó pass.

Quy ước chung:
- File `__tests__/fe-pose-*.test.ts`, import từ `@/utils/pose`. Không mock gì, không gọi mạng.
- So số thực dùng `toBeCloseTo(x, 2)` trừ khi ghi "đúng bằng".
- Rule giả dùng trong test FSM (**chỉ là dữ liệu test**, không phải ngưỡng thật):
  - `SQ` = `{ joint: ['hip','knee','ankle'], start: 'extended', first_phase: 'eccentric', extended_deg: 160, flexed_deg: 100, partial_deg: 130, partial_mistake_code: 'SQUAT_SHALLOW_DEPTH' }`
  - `CURL` = `{ joint: ['shoulder','elbow','wrist'], start: 'extended', first_phase: 'concentric', extended_deg: 150, flexed_deg: 60, partial_deg: 100, partial_mistake_code: null }`
  - `DL` = `{ joint: ['shoulder','hip','knee'], start: 'flexed', first_phase: 'concentric', extended_deg: 165, flexed_deg: 100, partial_deg: 130, partial_mistake_code: null }`
- Chuỗi mẫu viết dạng `(t_ms, angle_deg)`, đưa lần lượt vào `update`.
- `L(vis)` là mảng 33 landmark `{ x: 0, y: 0, visibility: vis }`. Test ghi đè các chỉ số cần dùng.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| POSE-01 | `angleDeg` | `b=(0,0)`: `a=(1,0)` với `c=(0,1)`, `(1,1)`, `(-1,0)`, `(2,0)`, `(0.1,1)`; `angleDeg(c,b,a)` với `c=(0,1)`; 3D: `a=(1,0,0)`, `b=(0,0,0)`, `c=(0,0,1)` có `use3d: true` và không có `use3d`; `use3d: true` khi `a` thiếu `z` | Đúng bằng lần lượt `90`, `45`, `180`, `0`, `84.29`; đảo thứ tự vẫn `90`; 3D `90`; không `use3d` thì `null` (`c` trùng `b` trên mặt phẳng xy); thiếu `z` thì `null` |
| POSE-02 | `angleDeg`: lỗi và biên số học | `a` trùng `b`; `c` trùng `b`; một toạ độ là `NaN`; một toạ độ là `Infinity`; gần thẳng hàng `a=(0.1,0.2)`, `b=(0.2,0.4)`, `c=(0.3,0.6)`; cùng hướng `a=(0.2,0.4)`, `b=(0.1,0.2)`, `c=(0.3,0.6)` | 4 ca đầu trả `null`. Gần thẳng hàng trả đúng `180`, cùng hướng trả đúng `0`, không bao giờ `NaN`. Mọi kết quả số có tối đa 2 chữ số thập phân |
| POSE-03 | `LANDMARK_INDEX`, `toPixelLandmarks`, `pickSide`, `measureJoint` | Chỉ số 6 khớp. `toPixelLandmarks([{x:0.5,y:0.25,z:0.1,visibility:0.8}], 640, 480)`; `width = 0`. `pickSide(…, ['hip','knee','ankle'], 0.5)` với: (a) trái 0.9, phải 0.3; (b) trái có một landmark 0.4, phải 0.6; (c) hai bên 0.49; (d) hai bên đúng 0.5; (e) không có `visibility`; (f) mảng chỉ có 20 phần tử; (g) phải 0.9 nhưng `x` gối phải là `NaN`, trái 0.8. `measureJoint` với hông trái `(0,0)`, gối trái `(1,0)`, cổ chân trái `(1,1)`, bên trái 0.9 | Chỉ số đúng bảng mục 2.4 (`hip.left === 23`, `ankle.right === 28`…). Pixel: `{ x: 320, y: 120, z: 64, visibility: 0.8 }`; `width 0` ném `RangeError`. pickSide: (a) `left`, (b) `right`, (c) `null`, (d) `left`, (e) `left`, (f) `null`, (g) `left`. measureJoint: góc tại gối giữa hông `(0,0)` và cổ chân `(1,1)`, ra `{ side: 'left', angle_deg: 90 }` |
| POSE-04 | `POSE_RULES` (file thật) | Đọc `require('../../shared/constants/pose-rules.json')` từ test và so với `POSE_RULES` | `validatePoseRules(raw)` không ném lỗi và `toEqual(raw)`; `POSE_RULES` `toEqual(raw)` (một nguồn, không chép). `version === 1`; `min_visibility` thuộc (0, 1]. Key đúng 6 slug mục 2.3. Mỗi bài có `source` không rỗng; `view`, `rep.joint`, `start`, `first_phase`, `partial_mistake_code`, `mistake_code`, `joint`, `phases`, `severity` của mỗi check đúng bảng mục 2.3; cận được ghi là số thì là số trong [0, 180], cận ghi `null` thì là `null`. Mọi mã lỗi thuộc seed của đúng bài đó: squat `SQUAT_BACK_ROUNDING`, `SQUAT_KNEE_VALGUS`, `SQUAT_HEEL_LIFT`, `SQUAT_SHALLOW_DEPTH`; push-up `PUSHUP_HIP_SAG`, `PUSHUP_PARTIAL_ROM`; barbell-curl `CURL_ELBOW_DRIFT`, `CURL_BODY_SWING`; overhead-press `OHP_LUMBAR_ARCH`, `OHP_BAR_FORWARD` |
| POSE-05 | `validatePoseRules`: dữ liệu sai | Từ một fixture hợp lệ có một slug `push-up`, mỗi ca sửa một chỗ: gốc `null`; gốc `[]`; `version: 2`; `min_visibility: 0`; `min_visibility: 1.5`; slug `"Push Up"`; `source: "  "`; `view: "top"`; `rep.joint` có `"hand"`; `rep.joint` dài 2; `flexed_deg = extended_deg`; `partial_deg = flexed_deg`; `extended_deg: 181`; `start: "middle"`; `first_phase: "hold"`; `partial_mistake_code: "pushup_partial"`; `checks[0]` có `min_deg` và `max_deg` cùng `null`; `checks[0]` có `min_deg 120`, `max_deg 90`; `checks[0].phases: []`; `checks[0].phases: ["hold"]`; `checks[0].severity: "error"` | Mỗi ca ném `PoseRulesError` (`instanceof`), `message` chứa `path`, và `path` đúng lần lượt: `""`, `""`, `version`, `min_visibility`, `min_visibility`, `exercises.Push Up`, `exercises.push-up.source`, `exercises.push-up.view`, `exercises.push-up.rep.joint` (2 ca), `exercises.push-up.rep.flexed_deg`, `exercises.push-up.rep.partial_deg`, `exercises.push-up.rep.extended_deg`, `exercises.push-up.rep.start`, `exercises.push-up.rep.first_phase`, `exercises.push-up.rep.partial_mistake_code`, `exercises.push-up.checks.0`, `exercises.push-up.checks.0.min_deg`, `exercises.push-up.checks.0.phases` (2 ca), `exercises.push-up.checks.0.severity`. Fixture gốc không ném lỗi |
| POSE-06 | `hasAiRules`, `getPoseRules`, `AI_RULE_SLUGS`, `canUseAiTrainer` | `hasAiRules` với 6 slug mục 2.3, `'goblet-squat'`, `'leg-press'`, `''`, `'Barbell-Back-Squat'`, `' push-up'`, `'__proto__'`, `'constructor'`, `'toString'`. `getPoseRules('push-up')`, `getPoseRules('khong-co')`. `canUseAiTrainer` theo seed: `{slug:'barbell-back-squat', supports_ai_tracking:true}`, `{slug:'walking-lunge', supports_ai_tracking:false}`, `{slug:'goblet-squat', supports_ai_tracking:true}` | 6 slug cho `true`, mọi ca còn lại `false`. `getPoseRules('push-up').rep.joint` là `['shoulder','elbow','wrist']`; slug lạ cho `null`. `AI_RULE_SLUGS` là `['barbell-back-squat','barbell-curl','conventional-deadlift','overhead-press','push-up','walking-lunge']`. `canUseAiTrainer` lần lượt `true`, `false`, `false` |
| POSE-07 | `createRepCounter(SQ)`: một rep đủ biên độ | `(0,170)`, `(500,165)`, `(1000,150)`, `(2500,120)`, `(4000,95)`, `(4200,90)`, `(4500,110)`, `(5000,140)`, `(5500,165)` | Trạng thái/pha sau từng mẫu: `at_start/top`, `at_start/top`, `moving_out/eccentric`, `moving_out/eccentric`, `at_end/bottom`, `at_end/bottom`, `moving_back/concentric`, `moving_back/concentric`, `at_start/top`. Chỉ mẫu cuối có `completed_rep` = `{ rep_no: 1, start_offset_ms: 1000, eccentric_ms: 3000, pause_bottom_ms: 500, concentric_ms: 1000, pause_top_ms: 0, min_joint_angle_deg: 90, max_joint_angle_deg: 165, is_full_rom: true }`, `rep_count 1`, `partial_mistake_code null`. Các mẫu trước có `completed_rep null`, `rep_count 0` |
| POSE-08 | `SQ`: hai rep, `getReps`, nghỉ giữa rep | Chuỗi POSE-07, tiếp `(6500,170)`, `(7000,150)`, `(8000,98)`, `(8300,120)`, `(9000,162)`. Gọi `getReps()` sau mẫu `(5500,…)`, sau `(7000,…)` và ở cuối; gọi `summarizeTempo(getReps())` | Sau `(5500)`: rep 1 có `pause_top_ms 0`. Sau `(7000)`: rep 1 có `pause_top_ms 1500`. Cuối: `rep_count 2`; rep 2 = `{ rep_no: 2, start_offset_ms: 7000, eccentric_ms: 1000, pause_bottom_ms: 300, concentric_ms: 700, pause_top_ms: 0, min_joint_angle_deg: 98, max_joint_angle_deg: 162, is_full_rom: true }`. Tempo: `{ rep_count: 2, avg_eccentric_ms: 2000, avg_pause_bottom_ms: 400, avg_concentric_ms: 850, avg_pause_top_ms: 750, time_under_tension_ms: 8000, full_rom_pct: 100 }`. `getReps()` trả bản sao: sửa mảng trả về không làm đổi lần gọi sau |
| POSE-09 | Rep pha đầu concentric, bắt đầu ở flexed, `phaseOf` | `CURL`: `(0,160)`, `(400,140)`, `(1200,55)`, `(1500,58)`, `(1800,80)`, `(4800,155)`. `DL`: `(0,90)`, `(300,120)`, `(1300,170)`, `(2300,150)`, `(4300,95)`. `phaseOf` với 5 trạng thái cho `SQ` và `CURL` | `CURL`: pha lần lượt `bottom`, `concentric`, `top`, `top`, `eccentric`, `bottom`; rep = `{ rep_no: 1, start_offset_ms: 400, concentric_ms: 800, pause_top_ms: 600, eccentric_ms: 3000, pause_bottom_ms: 0, min_joint_angle_deg: 55, max_joint_angle_deg: 155, is_full_rom: true }`. `DL`: trạng thái lần lượt `at_start`, `moving_out`, `at_end`, `moving_back`, `at_start`; rep = `{ start_offset_ms: 300, concentric_ms: 1000, pause_top_ms: 1000, eccentric_ms: 2000, pause_bottom_ms: 0, min_joint_angle_deg: 95, max_joint_angle_deg: 170 }`. `phaseOf`: `SQ` → `idle:null`, `at_start:'top'`, `moving_out:'eccentric'`, `at_end:'bottom'`, `moving_back:'concentric'`; `CURL` → `null`, `'bottom'`, `'concentric'`, `'top'`, `'eccentric'` |
| POSE-10 | `SQ`: biên ngưỡng, nảy ở đáy, nhảy vùng | (a) `(0,130)`, `(100,90)`, `(200,159.9)`, `(300,160)`. (b) Counter mới: `(0,170)`, `(1000,100.1)`, `(2000,100)`, `(2500,100.1)`, `(3000,100)`, `(3500,159.9)`, `(4000,160)`. (c) Counter mới: `(0,170)`, `(1000,90)`, `(2000,170)` | (a) Ba mẫu đầu `idle`, `phase null`; mẫu `160` (bằng `extended_deg`) sang `at_start`. (b) `(1000)` `moving_out`; `(2000)` `at_end` (bằng `flexed_deg`); `(2500)` `moving_back`; `(3000)` `at_end`; `(3500)` `moving_back`; `(4000)` hoàn tất rep `{ start_offset_ms: 1000, eccentric_ms: 1000, pause_bottom_ms: 1500, concentric_ms: 500, min_joint_angle_deg: 100, max_joint_angle_deg: 160, is_full_rom: true }`, `rep_count 1`. (c) `(1000)` vào thẳng `at_end`; `(2000)` hoàn tất rep `{ start_offset_ms: 1000, eccentric_ms: 0, pause_bottom_ms: 1000, concentric_ms: 0, is_full_rom: true }` |
| POSE-11 | Rep thiếu biên độ và nhiễu | (a) `SQ`: `(0,170)`, `(1000,150)`, `(2000,125)`, `(2600,128)`, `(3000,165)`, rồi nhiễu `(4000,145)`, `(4500,140)`, `(5000,170)`, rồi `(6000,150)`, `(7000,95)`, `(8000,165)`; gọi `getReps()`. (b) `SQ` mới: `(0,170)`, `(1000,130)`, `(2000,170)`. (c) `DL` mới: `(0,90)`, `(1000,130)`, `(2000,95)` | (a) Mẫu `(3000)` cho `completed_rep` = `{ rep_no: 1, start_offset_ms: 1000, eccentric_ms: 1000, pause_bottom_ms: 0, concentric_ms: 1000, min_joint_angle_deg: 125, max_joint_angle_deg: 165, is_full_rom: false }`, `partial_mistake_code 'SQUAT_SHALLOW_DEPTH'`, `rep_count 1`. Mẫu `(5000)`: `at_start`, `completed_rep null`, `partial_mistake_code null`, `rep_count 1`. Mẫu `(8000)`: rep 2 `{ rep_no: 2, start_offset_ms: 6000, is_full_rom: true }`, `partial_mistake_code null`. `getReps()[0].pause_top_ms === 3000`. (b) Mẫu `130` (bằng `partial_deg`) được tính: rep `is_full_rom false`, `eccentric_ms 1000`, `concentric_ms 1000`. (c) rep `is_full_rom false`, `concentric_ms 1000`, `eccentric_ms 1000`, `partial_mistake_code null` |
| POSE-12 | Mẫu không hợp lệ, `reset`, ngưỡng sai | (a) `SQ`: `(0,null)`, `(100,170)`, `(1100,150)`, `(2100,95)`, mẫu lỗi `(2200,NaN)`, `(2300,Infinity)`, `(2400,-0.1)`, `(2500,180.1)`, `(2000,170)` (lùi thời gian), rồi `(3100,165)`. (b) Mẫu `(…,0)` và `(…,180)` trên counter mới. (c) `reset()` sau (a). (d) `createRepCounter` với `SQ` sửa `flexed_deg: 160`; `partial_deg: 100`; `partial_deg: 160`; `extended_deg: 181`; `flexed_deg: NaN` | (a) Mẫu `null` cho `state 'idle'`. Mỗi mẫu lỗi trả `state 'at_end'`, `completed_rep null`, không đổi kết quả. Mẫu `(3100)` cho rep `{ start_offset_ms: 1000, eccentric_ms: 1000, pause_bottom_ms: 1000, concentric_ms: 1000 }` (`t0 = 100`; mẫu lùi thời gian không được ghi làm `leaveO`). (b) Góc `0` và `180` được nhận (`180` đưa `idle` sang `at_start`). (c) Sau `reset()`: `getReps()` là `[]`; mẫu `(5000,170)` cho `at_start`, `rep_count 0`. (d) Cả 5 ca ném `RangeError` |
| POSE-13 | `checkPose` | Rule giả có `checks`: `[{ mistake_code: 'TEST_MIN_ANGLE', joint: ['shoulder','hip','knee'], min_deg: 90, max_deg: null, phases: ['eccentric','bottom','concentric'], severity: 'critical' }, { mistake_code: 'TEST_MAX_ANGLE', joint: ['shoulder','elbow','wrist'], min_deg: null, max_deg: 90, phases: ['eccentric','bottom','concentric','top'], severity: 'warning' }]`, `minVisibility 0.5`. `L(0.1)`, bên trái 0.9, hông trái `(0,0)`, gối trái `(1,0)`; khuỷu và cổ tay trái dựng sao cho góc khuỷu đúng 90. Vai trái: (a) `(0.1,1)` phase `eccentric`; (b) `(0,1)`; (c) `(-0.1,1)`; (d) như (a) với phase `top`; (e) như (a) với phase `null`; (f) mọi visibility 0.3; (g) bên phải 0.9 (hông `(0,0)`, gối `(1,0)`, vai `(0.1,1)` ở chỉ số bên phải), bên trái 0.2; (h) như (a) và góc khuỷu dựng thành 120 | (a) đúng 1 phần tử `{ mistake_code: 'TEST_MIN_ANGLE', severity: 'critical', joint: ['shoulder','hip','knee'], side: 'left', measured_angle_deg: 84.29 }`. (b) `[]` (bằng ngưỡng không vi phạm). (c) `[]`. (d) không có `TEST_MIN_ANGLE`. (e) `[]`. (f) `[]` (không thấy khớp thì không vi phạm). (g) `TEST_MIN_ANGLE` có `side: 'right'`. (h) hai phần tử theo thứ tự `TEST_MIN_ANGLE`, `TEST_MAX_ANGLE` (`measured_angle_deg 120`, `severity 'warning'`) |
| POSE-14 | `summarizeTempo` | (a) 3 rep: `{ecc 3000, pb 200, conc 1000, pt 300, full true}`, `{2901, 100, 1100, 300, true}`, `{2000, 0, 901, 0, false}`. (b) 2 rep có `eccentric_ms` 1000 và 1001 (các pha khác 0, full true). (c) `[]` | (a) `{ rep_count: 3, avg_eccentric_ms: 2634, avg_pause_bottom_ms: 100, avg_concentric_ms: 1000, avg_pause_top_ms: 200, time_under_tension_ms: 11802, full_rom_pct: 66.7 }`. (b) `avg_eccentric_ms: 1001` (0,5 làm tròn lên như `round()` của PostgreSQL với số dương). (c) `null` |
| POSE-15 | `correctFormPct` | `(0,0)`, `(10,0)`, `(3,1)`, `(3,3)`, `(2,3)`, `(-1,0)`, `(2.5,1)`, `(3,NaN)` | Lần lượt `null`, `100`, `66.67`, `0`; 4 ca cuối ném `RangeError` |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Một nguồn ngưỡng.** Bảng luật đặt ở `shared/constants/pose-rules.json` theo `06-ai-contracts.md` §3.3 và ghi chú của `modules.json`. Frontend import trực tiếp file này, không chép. `shared/` không phải đường dẫn bảo vệ (`check_done.py` `PROTECTED_ALWAYS`, `targets.py`).
2. **Metro.** Expo chỉ bundle file trong thư mục dự án, nên phải thêm `frontend/metro.config.js` với `watchFolders` chứa `../shared`. File này không phải core (`targets.py`, `frontend-standards.md` §2). Jest và `tsc` không kiểm được phần này; owner kiểm bằng `npx expo start` (Q4). `tsconfig.json` (core) kế thừa `expo/tsconfig.base`, vốn bật `resolveJsonModule`. Nếu `tsc` không cho import JSON thì **dừng lại và báo**, KHÔNG sửa `tsconfig.json`.
3. **Khoá theo `catalog.exercises.slug`** (06-ai-contracts §3.2: `exercise_slug`). Sáu bài trong ghi chú "squat, deadlift, push-up, bicep curl, shoulder press, lunge" được ánh xạ sang slug seed: `barbell-back-squat`, `conventional-deadlift`, `push-up`, `barbell-curl`, `overhead-press`, `walking-lunge`.
   - Chọn `overhead-press` thay vì `dumbbell-shoulder-press`, vì chỉ bài này có `supports_ai_tracking = true` và có mã lỗi `ai_detectable`.
   - Chọn `barbell-curl` vì seed không có "dumbbell bicep curl".
4. **Số ngưỡng** (`extended_deg`, `flexed_deg`, `partial_deg`, `min_deg`, `max_deg`, `min_visibility`) do agent đặt.
   - Mỗi bài PHẢI có `source` ghi nguồn cụ thể (tài liệu kinesiology/ExRx theo `AGENT_RESOURCES.md` §2, bài báo, hoặc tài liệu MediaPipe cho `min_visibility`), theo `AGENT_RESOURCES.md` §0 quy tắc 3 và §4. KHÔNG ghi nguồn chung chung.
   - Test không khẳng định giá trị số của file thật (POSE-04 chỉ kiểm cấu trúc và ràng buộc). Test FSM dùng rule giả. Nhờ vậy owner chỉnh ngưỡng sau này không làm vỡ test (Q2).
5. **Khớp dùng chung** chỉ gồm `shoulder`, `elbow`, `wrist`, `hip`, `knee`, `ankle`. Đây là 6 khớp có ở cả MediaPipe Pose (33 điểm, `AGENT_RESOURCES.md` §4) và keypoint COCO-17 của YOLOv8-Pose mà worker dùng. Vì thế không dùng gót hay mũi chân.
   - Bên trái/phải chọn tự động theo `visibility`, vì camera đặt ngang người (`view: side`).
   - Toạ độ chuẩn hoá của MediaPipe phải đổi sang pixel (`toPixelLandmarks`) trước khi đo góc, để tỉ lệ khung hình không làm méo góc. Việc gọi đổi này thuộc `fe-ai-trainer`.
6. **Luật tư thế** chỉ dùng góc 3 điểm (Mô tả dự án §5: "Vai-Hông-Gối"). Mỗi luật gắn với `catalog.exercise_mistakes.code` có thật trong seed, để `fe-ai-trainer` đổi được sang `mistake_id` khi gửi `/ai/pose-analyses`.
   - `SQUAT_BACK_ROUNDING` là `critical`, theo ví dụ trong `backend/app/schemas/pose_analysis.py`. Các luật khác là `warning` (mặc định của `IssueSeverity`).
   - Bằng ngưỡng thì không vi phạm. Không thấy khớp thì không tính vi phạm.
7. **FSM** theo Mô tả §6 (UP→DOWN→UP, timestamp hệ thống), tổng quát hoá bằng `start` và `first_phase` để đếm được cả bài bắt đầu ở vị trí gập (deadlift, overhead press) và bài có pha đầu là concentric (curl).
   - Có trễ nhờ hai ngưỡng tách nhau.
   - Mốc thời gian lấy theo mẫu, không nội suy.
   - Pha nghỉ ở vị trí bắt đầu được tính cho rep **trước đó**, khớp ví dụ `RepEventInput` (`start_offset` rep 2 ≈ tổng các pha của rep 1). Rep cuối có pha nghỉ này bằng 0, để thời gian đứng chờ trước khi bấm "Dừng" không làm sai tempo trung bình (Q6).
8. **Rep thiếu biên độ được đếm**, với `is_full_rom: false`. Cột `is_full_rom` và `full_rom_pct` của `training.set_rep_events`/`v_set_tempo` cho thấy DB thiết kế để lưu loại rep này.
   - Chỉ tính khi góc đã vượt `partial_deg`; dao động nhỏ hơn bị bỏ như nhiễu.
   - `partial_mistake_code` (`SQUAT_SHALLOW_DEPTH`, `PUSHUP_PARTIAL_ROM`) giúp màn camera cảnh báo (Q5).
9. **Tempo và % đúng form** dùng đúng công thức DB: `training.v_set_tempo` (`round(avg)`, TUT là tổng 4 pha, `full_rom_pct` làm tròn 1 chữ số) và `correct_form_pct numeric(5,2)`. Nhờ vậy số trên app khớp số backend tính lại.
10. **Góc làm tròn 2 chữ số thập phân.** Phép so sánh ngưỡng nhờ đó tất định, và khớp kiểu `numeric` của `measured_angle_deg`/`*_joint_angle_deg` khi gửi lên backend.
11. **Không có `error.code`**, vì module không gọi API. Lỗi lập trình (ngưỡng sai, tham số sai) ném `RangeError`; lỗi dữ liệu JSON ném `PoseRulesError` có `path`.
12. Không sửa file core, không thêm thư viện. Tuân thủ `frontend-standards.md` §5: hàm ≤ 40 dòng logic, ≤ 4 tham số, file ≤ 300 dòng, không `any`, không `console.log`. FSM nên tách thành các hàm chuyển trạng thái nhỏ để qua `complexity ≤ 10` của eslint.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** `walking-lunge` có luật nhưng seed `04_exercises_more.sql` đặt `supports_ai_tracking = false` (và mã `LUNGE_KNEE_VALGUS` có `ai_detectable = false`), nên `canUseAiTrainer` trả `false` và nút AI không hiện. Có sửa seed bằng migration thành `true` không? Ngược lại, `goblet-squat`, `bulgarian-split-squat`, `romanian-deadlift`, `barbell-bench-press`, `dumbbell-bench-press`, `dumbbell-row`, `barbell-row`, `pull-up`, `plank` có `supports_ai_tracking = true` nhưng chưa có luật, nên nút AI cũng ẩn. Có bổ sung luật cho các bài này ở module sau không?
- **Q2.** Owner cần kiểm chứng các ngưỡng số và `source` agent đã đặt, bằng tài liệu và thử thật trên điện thoại, rồi chỉnh trực tiếp trong JSON (không cần sửa code).
- **Q3.** Các lỗi cần góc nhìn chính diện hoặc điểm gót/mũi chân/thanh tạ (`SQUAT_KNEE_VALGUS`, `SQUAT_HEEL_LIFT`, `DEADLIFT_*`, `OHP_BAR_FORWARD`, `LUNGE_KNEE_VALGUS`) chưa có luật. Có cần mở rộng định dạng JSON (thêm loại luật ngoài góc 3 điểm, hoặc `view: front`) không? Mở rộng thì phải sửa đồng thời `ai-video-worker`.
- **Q4.** Owner kiểm `npx expo start` và dev build (EAS) có bundle được `shared/constants/pose-rules.json` qua `metro.config.js` không. EAS phải tải lên cả thư mục `shared/`.
- **Q5.** Xác nhận cách đếm rep thiếu biên độ (vẫn tăng số rep, `is_full_rom = false`). Nếu nhóm muốn **không** đếm thì đổi mục 2.5 và POSE-11.
- **Q6.** Xác nhận pha nghỉ ở vị trí bắt đầu của rep cuối bằng 0.
