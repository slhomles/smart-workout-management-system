---
module: fe-pose-engine-v3
branch: feat/add-fe-pose-engine-v3
commit_scope: fe-pose-engine-v3
owner: member2
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE engine tư thế v3 (biên dung sai, replay, tách render, GPU, đo hiệu năng)

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Làm engine chỉnh tư thế realtime của app (chức năng 5 phương án 1A, chức năng 6) **chính xác hơn, nhanh hơn và đo được**, trong đợt
"Chỉnh tư thế v3":
- thêm biên dung sai `margin_deg` cho luật, với câu chữ giống hệt bản Python của worker (module `ai-pose-standards-v3`), để giảm báo nhầm
  quanh ngưỡng do nhiễu đo;
- thêm bộ **phát lại (replay)** chuỗi landmark qua **đúng** engine TypeScript của app, để thí nghiệm đánh giá đo chính code chạy trên
  điện thoại thay vì một bản viết lại;
- tách xử lý khung khỏi render, dùng thời gian của khung hình, thử GPU delegate kèm tự lùi về CPU;
- thêm màn hiển thị số đo hiệu năng (HUD) và profile `legacy` tái tạo cấu hình cũ, để đo trước/sau trên **cùng một bản build**.

Không thêm màn hình mới cho người dùng, không đổi API backend.

## 2. Phạm vi

Các task được đánh dấu **[LÕI]** (bắt buộc) hoặc **[CẮT ĐƯỢC]** (làm nếu còn thời gian, theo đúng thứ tự). Mọi test case không đánh dấu
[CẮT ĐƯỢC] là tiêu chí nghiệm thu bắt buộc.

### 2.1. File thêm / sửa trong `frontend/`

| File | Hành động | Mô tả |
|---|---|---|
| `src/utils/pose/margin.ts` | Tạo | Cổng `margin_deg` (§2.2) |
| `src/utils/pose/hold-timer.ts` | Tạo | `createHoldTimer` đếm thời gian giữ cho bài isometric (§2.3); module `fe-ai-trainer-ux-v3` dùng lại |
| `src/screens/ai-trainer/engine-profile.ts` | Tạo | Hàm dựng option của session cho profile `v3` và `legacy` (§2.5) |
| `src/screens/ai-trainer/publish-gate.ts` | Tạo | `shouldPublish` (§2.4) |
| `src/screens/ai-trainer/replay/landmark-sequence.ts`, `replay-run.ts` | Tạo | Đọc C4, chạy session, ghi C5 (§2.3) |
| `src/screens/ai-trainer/perf/perf-stats.ts`, `PerfHud.tsx`, `usePerfProbe.ts` | Tạo | Thống kê và HUD hiệu năng (§2.6) |
| `src/screens/ai-trainer/camera/frame-time.ts`, `delegate-policy.ts`, `delegate-store.ts`, `pose-camera-config.ts`, `usePoseDelegate.ts` | Tạo | Thời gian khung, chọn delegate, cấu hình camera (§2.4, §2.5) |
| `tools/pose-replay/run.replay.ts` | Tạo | Lớp I/O của replay, chạy bằng `jest.replay.config.js` (§2.3) |
| `jest.replay.config.js` | Tạo | Config jest **riêng** cho replay (không sửa `jest.config.js`, là file core) |
| `test-utils/fe-pose-engine-v3-data.ts` | Tạo | Dữ liệu tổng hợp dùng chung cho test |
| `src/types/pose.ts` | Sửa | `FormCheck.margin_deg?: number` |
| `src/utils/pose/rules-validate.ts` | Sửa | Kiểm `margin_deg` (§2.2), khoảng 10 dòng trong `validateCheckTail` |
| `src/utils/pose/index.ts` | Sửa | Export các hàm mới |
| `src/screens/ai-trainer/pose-session.ts` | Sửa | Gắn cổng margin trước debounce; tối đa 5 dòng (file đang 278/300 dòng) |
| `src/screens/ai-trainer/trainer-engine.ts`, `useTrainerFlow.ts`, `trainer-access.ts`, `CameraStage.tsx`, `LiveView.tsx` | Sửa | Tham số route `profile`, `delegate`, `perf`; cổng publish; HUD |
| `src/screens/ai-trainer/camera/PoseCamera.tsx`, `pose-frame.ts`, `index.web.ts` | Sửa | `memo`, thời gian khung, format camera, delegate |
| `__tests__/fe-pose-engine-v3*.test.ts(x)` | Tạo | Test `PENG-01`..`PENG-14` |

### 2.2. Biên dung sai `margin_deg` (task 1, [LÕI])

- **Kiểu:** `FormCheck` có thêm field tuỳ chọn `margin_deg?: number`.
- **Validator** (`rules-validate.ts`): chỉ hợp lệ với check `joint_angle` (không có `type`) và `segment_tilt`. Giá trị phải là số hữu hạn
  trong [0, 20]; không nhận chuỗi, bool hay NaN. Sai giá trị, hoặc đặt trên `x_alignment`/`knee_valgus`, thì báo lỗi bằng
  `fail(path, …)` như các field khác. Luật không có field này vẫn hợp lệ như cũ.
- **Câu chữ bắt buộc, giống hệt bản Python** (spec `ai-pose-standards-v3` §2.4):
  - khi check đang **không** vi phạm, chỉ vào vi phạm nếu vượt ngưỡng quá `margin_deg` (`v < min − m` hoặc `v > max + m`);
  - khi đang vi phạm, thoát khi giá trị quay về trong ngưỡng gốc (`min ≤ v ≤ max`);
  - khung không chấm được check đó (ngoài pha **hoặc** thiếu khớp nên không đo được) thì trạng thái về "không vi phạm";
  - trạng thái lưu theo `mistake_code`, mỗi session một bộ;
  - cổng margin đặt **trước** bước debounce 150 ms;
  - `margin_deg` không có hoặc bằng 0 thì kết quả giống hệt hiện nay.
- **Cài đặt:** `createMarginGate()` bọc ngoài `check.ts:evaluateChecks` (không sửa `check.ts`), gắn vào
  `pose-session.ts:evaluateFrameViolations` trước `debounceViolations`. Tắt được bằng option `margin: false` (dùng cho profile `legacy`).
  Payload vi phạm (`toViolation`) không chứa ngưỡng, nên việc nới ngưỡng không lộ ra ngoài.
- **Ca kiểm chung:** đọc `shared/eval-contracts/margin-cases.v1.json` (do module `ai-pose-standards-v3` commit) bằng `fs` trong test.

### 2.3. Replay qua đúng engine của app (task 2, [LÕI])

- `parseLandmarkSequence(obj) → { frames: PoseFrame[], meta }`:
  - đọc C4 `sw-landmarks/v1` (spec `ai-pose-eval-data` §2.11);
  - khung có `landmarks: null` thành `PoseFrame` với `landmarks: []`;
  - `width`/`height` lấy từ C4; bỏ qua `labels` và `origin`;
  - lỗi (sai `schema`/`layout`, `t_ms` không tăng nghiêm ngặt, khung khác 33 điểm, số không hữu hạn, slug không có luật) ném
    `ReplayInputError` có `path`, cùng mẫu `PoseRulesError`.
- `runReplay(sequence, rules, profile)`: dựng session bằng **chính** hàm option mà app dùng (`engine-profile.ts`), cho từng khung qua
  `createPoseSession`, rồi `finish()`.
- `toReplayPrediction(result, meta) → C5 sw-replay/v1` với **đúng 13 key**:

| Field | Ngữ nghĩa |
|---|---|
| `schema` | `"sw-replay/v1"` |
| `sequence_id`, `exercise_slug` | chép từ C4 |
| `engine` | `"ts"` |
| `engine_version` | `"<version trong app.json>+<v3\|legacy>"` |
| `rules_sha256` | SHA-256 hex thường của **bytes thô** file luật đã dùng (cùng định nghĩa C6) |
| `rep_count`, `rep_events`, `evaluated_frames` | lấy nguyên từ `PoseSessionResult`; `rep_events` đủ 9 field của `RepEvent` (`src/types/pose.ts`) |
| `mistake_counts` | số "issue" theo mã lỗi: mỗi cặp mã–`rep_no` tính một lần, gồm cả mã partial, chỉ ghi mã có số đếm ≥ 1 |
| `count_unit` | `"issues"` |
| `partial_reps` | số lần `FrameResult.partial_mistake_code` chuyển từ null sang khác null |
| `hold_ms` | bài isometric: Σ min(Δt, 500) giữa hai khung liền nhau mà cả hai đều thấy người và đang ở pha `hold`; bài đếm rep: `null` |

- `createHoldTimer()` cài đúng công thức `hold_ms` ở trên và trả cả giá trị đang chạy, để màn plank (module `fe-ai-trainer-ux-v3`) dùng lại.
- **Lớp I/O:** `tools/pose-replay/run.replay.ts` đọc mọi file C4 trong thư mục `SW_REPLAY_IN`, ghi `<OUT>/<sequence_id>.ts.json` vào
  `SW_REPLAY_OUT`, profile theo `SW_REPLAY_PROFILE` (`v3` mặc định), luật theo `SW_REPLAY_RULES` (mặc định
  `shared/constants/pose-rules.json`).
  - `jest.replay.config.js` có `testMatch` riêng chỉ khớp `*.replay.ts`, `collectCoverage: false`, `testTimeout` lớn. Nhờ vậy `npx jest`
    thường và CI không chạy file này.
  - `tools/` cũng bị `tsc` và `eslint` quét (`no-console: error`), nên dùng mẫu `/// <reference types="node" />` kèm `fs` như
    `src/__tests__/ui-rules.test.ts` và in bằng `process.stdout.write`.

### 2.4. Tách xử lý khung khỏi render (task 3, [LÕI])

- `frame-time.ts:nextFrameTime(prev, now, inferenceTime)`: `t_ms = now − inferenceTime` (`now` từ `performance.now()`), ép tăng nghiêm
  ngặt (không lớn hơn khung trước thì lấy `prev + 1`). Thay `Date.now()` trong `pose-frame.ts`.
- `publish-gate.ts:shouldPublish(prev, next, t_ms)`: đẩy cập nhật lên React tối đa khoảng 15 Hz theo `t_ms`. Đẩy **ngay** khi đổi
  `stage`, `rep_count`, tập mã lỗi, `partial_code`, `seconds_left` hoặc `framing_issue`. Profile `legacy` đẩy mọi khung như cũ.
- `memo(PoseCamera)`; `onError` ổn định bằng `useCallback`; `useCameraFormat` chọn 640×480 @30 fps. Các hằng (biến thể model, kích thước,
  fps) gom vào `camera/pose-camera-config.ts`; biến thể mặc định vẫn là `full`.

### 2.5. Delegate GPU kèm tự lùi CPU, và profile đo (task 4, [LÕI])

- **Chọn delegate:** `delegate-policy.ts:nextDelegateDecision(state, event)` là reducer thuần.
  - Lựa chọn lưu bằng SecureStore, key `pose_delegate_v1`, ba giá trị `gpu`, `cpu`, `gpu_pending`.
  - Chưa lưu thì thử GPU và ghi `gpu_pending`; có kết quả đầu tiên thì ghi `gpu`.
  - Lỗi, hoặc quá `GPU_PROBE_TIMEOUT_MS = 4000` (nhỏ hơn `NO_FRAME_TIMEOUT_MS = 5000`) mà chưa có kết quả, thì ghi `cpu` và remount
    camera bằng `key`. Mỗi session remount tối đa một lần.
  - Khởi động mà gặp `gpu_pending` (lần trước GPU treo) thì dùng `cpu`; giá trị lạ coi như chưa lưu.
  - Watchdog là bắt buộc, vì `createDetector` của binding 0.4.0 lỗi chỉ `console.error`, không gọi `onError`.
- **Nạp lựa chọn:** việc đọc delegate (bất đồng bộ) bắt đầu ngay khi vào màn, để camera không mount trễ làm đỏ các test AITR/FCAF đang có.
- **Tham số route để đo** (không lưu, đọc qua `trainer-access.ts:TrainerParams`):
  - `profile=legacy|v3`;
  - `delegate=cpu|gpu` (bỏ qua lựa chọn đã lưu);
  - `perf=1` (bật HUD).
- **`engine-profile.ts`:**
  - `legacy` = CPU, model Full, không đặt format camera, đẩy mọi khung, không margin;
  - `v3` = mặc định mới.
  - `memo(PoseCamera)` không tắt được trong `legacy`; điều này phải ghi trong báo cáo đo.

### 2.6. HUD hiệu năng (task 5, [LÕI])

- **Khi `perf=1`:** HUD hiện các chỉ số sau.
  - FPS;
  - `inferenceTime` p50/p95;
  - thời gian JS của hàm xử lý khung p50/p95;
  - số khung rớt ước lượng: Σ max(0, round(gap / 33,3) − 1);
  - thời gian tới kết quả đầu tiên, tới lúc thấy người, tới lúc sẵn sàng;
  - delegate, biến thể model, format camera.
- **Cách cập nhật:** số liệu giữ trong ref; HUD vẽ lại 1 lần mỗi giây; bộ đệm mẫu có giới hạn.
- **Cuối hiệp:** có nút "Chia sẻ số đo" (có `accessibilityRole`, `accessibilityLabel`), gọi `Share.share` với JSON `sw-perf/v1`.
- **Giao diện:** HUD dùng token màu và chữ trong `src/styles/theme.ts`, không viết mã màu. Không có `perf=1` thì không render gì.

### 2.7. [CẮT ĐƯỢC] Cắt theo thứ tự, mục đầu cắt trước

(a) tham số `model=lite` và `fps=15` → (b) làm mượt `segment_tilt`/`x_alignment` (nên chờ kết quả E5) → (c) mọi check trong một khung dùng
cùng một bên → (d) lọc theo `presence` và trạng thái "không chắc chắn" → (e) sửa thang z trong `toPoseFrame`: `zScaleFor` đưa z về
cùng thang với x sau khi chuyển toạ độ view, **không** sửa `landmarks.ts:35`.

## 3. Ngoài phạm vi

- Không đổi giá trị ngưỡng trong `pose-rules.json` (module `fe-pose-rules-v3`), không thêm check hay mã lỗi.
- Không thêm thư viện (giọng nói, giữ màn hình sáng là của module `fe-ai-trainer-ux-v3`); không sửa file core (`jest.config.js`,
  `jest.setup.ts`, `src/services/api/`, `src/styles/theme.ts`, …).
- Không đổi giao diện người dùng ngoài HUD (chỉ hiện khi `perf=1`); không đổi API hay payload gửi backend.
- Không sửa `.github/` (đổi biến thể model trên APK cần người sửa workflow).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/features/ai-pose-eval-data.md` §2.11 (C4, C5); `docs/features/ai-pose-standards-v3.md` §2.4 (câu chữ `margin_deg`, file ca kiểm).
- `docs/features/fe-ai-trainer.md`, `docs/features/fe-pose-stabilizer.md`, `docs/features/fe-camera-framing.md` (hành vi hiện có phải giữ).
- `frontend/src/screens/ai-trainer/pose-session.ts`, `trainer-engine.ts`, `useTrainerFlow.ts`, `camera/PoseCamera.tsx`, `camera/pose-frame.ts`;
  `frontend/src/utils/pose/check.ts`, `stabilizer.ts`, `rules-validate.ts`; `frontend/test-utils/fe-ai-trainer-pose-data.ts`.

## 5. Test cases

Mỗi test phải bắt đầu tên bằng ID (`it('PENG-01 …')`). Dữ liệu tổng hợp, không camera thật, không mạng.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| PENG-01 | `rules-validate` (`margin_deg`) | `margin_deg` 0, 5, 20 trên `joint_angle` và `segment_tilt`; rồi `-1`, `20.5`, `NaN`, `"5"`, và đặt trên `x_alignment`/`knee_valgus` | Hợp lệ thì trả đúng object; sai thì `PoseRulesError` đúng path |
| PENG-02 | `createMarginGate` | Mọi ca của `shared/eval-contracts/margin-cases.v1.json` | Từng bước cho đúng `expect_violation` |
| PENG-03 | Margin trong session | `segment_tilt` max 25, margin 5: 29 → 31 → khung ngoài pha → 27; rồi khung trong pha thiếu khớp | Lần lượt: không lỗi, vào lỗi, reset, không lỗi; khung thiếu khớp cũng reset |
| PENG-04 | Tương thích ngược | Luật không có margin hoặc margin 0, chuỗi `SEQ` có sẵn | `PoseSessionResult` `toEqual` kết quả khi tắt cổng margin |
| PENG-05 | `parseLandmarkSequence` | C4 sai `schema`/`layout`, `t_ms` không tăng nghiêm ngặt, khung khác 33 điểm, số không hữu hạn, slug không có luật; khung `null` | Các ca lỗi ném `ReplayInputError` có path; khung `null` thành khung rỗng |
| PENG-06 | `runReplay` + C5 (squat) | Squat tổng hợp: 3 rep đủ, 1 rep nông, cong lưng ở rep 2 | C5: `rep_count 3`, 3 `rep_events` đủ 9 field, `mistake_counts` đúng, `partial_reps 1`, `hold_ms null` |
| PENG-07 | `runReplay` + `createHoldTimer` (plank) | Plank tổng hợp có khoảng hở 2 giây và một khung không người | `hold_ms` đúng công thức §2.3, `rep_events []` |
| PENG-08 | Định dạng C5 | So output với `shared/eval-contracts/replay-predictions.v1.example.json` | Cùng tập 13 key và kiểu; `engine_version` khớp `^\d+\.\d+\.\d+\+(v3\|legacy)$`; `rules_sha256` 64 ký tự hex |
| PENG-09 | `nextFrameTime` | Đồng hồ trùng hoặc lùi, `inferenceTime` dao động | `t_ms` vẫn tăng nghiêm ngặt |
| PENG-10 | `shouldPublish` | 30 khung cách 33 ms không đổi trạng thái; đổi stage, rep hoặc mã lỗi; profile `legacy` | Tối đa 1 lần publish mỗi 66 ms; đổi trạng thái thì publish ngay; `legacy` publish mọi khung |
| PENG-11 | `nextDelegateDecision`, `delegate-store` | Chưa lưu; có kết quả đầu tiên; lỗi; quá 4 giây; khởi động gặp `gpu_pending`; giá trị lạ; `legacy` | Lần lượt GPU + `gpu_pending`; `gpu`; `cpu` + remount; `cpu` + remount; `cpu`; coi như chưa lưu; `legacy` dùng CPU và không ghi |
| PENG-12 | `createPerfStats` | Mẫu tổng hợp có khoảng hở 100 ms ở 30 fps | Đúng FPS, các p50/p95, 2 khung rớt, các mốc thời gian; bộ đệm có giới hạn |
| PENG-13 | `PerfHud`, nút chia sẻ | Màn trainer có `perf=1`; rồi không có tham số | Có HUD và nút "Chia sẻ số đo" (có role, label), bấm gọi `Share.share` với JSON `sw-perf/v1`; không có tham số thì không có HUD |
| PENG-14 | [CẮT ĐƯỢC] `zScaleFor` | ViewCoordinator giả ở chế độ cover cắt hai bên | z sau `toPixelLandmarks` cùng thang với x |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

1. Không module nào trước đó có engine TypeScript chạy `margin_deg`; câu chữ ở §2.2 là chuẩn chung với Python. Nếu hai bản khác nhau trên
   một ca của `margin-cases.v1.json`, bản Python và file ca kiểm là đúng.
2. **Validator C5 bỏ qua key lạ**, nhưng bản ghi của app phải có **đúng** 13 key ở §2.3 (PENG-08 kiểm).
3. **Thời gian của chuỗi replay** lấy từ `t_ms` của C4, không lấy đồng hồ máy, nên replay tất định.
4. **Lệnh chạy thật** (người hoặc Claude, CI không chạy), từ `frontend/`:
   `SW_REPLAY_IN=<thư mục C4> SW_REPLAY_OUT=<thư mục ra> SW_REPLAY_PROFILE=v3 npx jest -c jest.replay.config.js`.
5. **Đo trên điện thoại** sau khi bản mới tới máy (OTA): mở
   `adb shell am start -a android.intent.action.VIEW -d "smartworkout://ai-trainer/barbell-back-squat?perf=1&profile=legacy"`, rồi
   `profile=v3&delegate=cpu`, rồi `profile=v3`. Mỗi cấu hình đo 3 lần × 60 giây, cùng máy, cùng ánh sáng; bấm "Chia sẻ số đo" và lưu
   JSON vào `docs/research/pose-accuracy/results/<run-id>/perf/`.
6. Binding `react-native-mediapipe-posedetection` 0.4.0 không reset handle khi cleanup, nên chỉ remount một lần mỗi session (§2.5).
7. Mọi file theo `frontend-standards.md` §5 (≤ 40 dòng logic mỗi hàm, file ≤ 300 dòng, ≤ 4 tham số); không `any`, không `console.log`.
   Không làm gãy test có sẵn (AITR, FCAF, FPST, FPRV, POSE, AIHUB…).
