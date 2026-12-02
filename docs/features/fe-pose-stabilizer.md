---
module: fe-pose-stabilizer
branch: feat/add-fe-pose-stabilizer
commit_scope: fe-pose-stabilizer
owner: phuc
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE Pose Stabilizer & 3D Angle Support

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Đồng bộ bộ lọc chống nhiễu pose (`PoseStabilizer`) từ server (`ai-services/app/video_worker/stabilizer.py`) sang app điện thoại (`frontend/src/utils/pose/`) và tích hợp vào camera AI real-time (`fe-ai-trainer`), đồng thời hỗ trợ tuỳ chọn đo góc 3D (`use3d`) bằng tọa độ `z` của MediaPipe Pose Landmarker để giảm sai số phối cảnh khi người tập đặt điện thoại chéo 30–60°. Thuộc chức năng 5 (Chỉnh tư thế) và chức năng 6 (Đếm rep & đo tempo).

## 2. Phạm vi

Không thêm route API mới, không thêm màn hình mới, không thêm thư viện ngoài.

### 2.1. File thêm / sửa trong `frontend/`

| File | Hành động | Mô tả |
|---|---|---|
| `frontend/src/utils/pose/stabilizer.ts` | Tạo mới | `StabilizerConfig`, `DEFAULT_STABILIZER_CONFIG`, `PoseStabilizer`, `createPoseStabilizer(config?)` |
| `frontend/src/utils/pose/landmarks.ts` | Mở rộng | `measureJoint(landmarks, joint, minVisibility, opts?: { use3d?: boolean })` — giữ nguyên hành vi mặc định `use3d: false`; khi `use3d: true` mà điểm thiếu `z` thì tự fallback đo 2D |
| `frontend/src/utils/pose/check.ts` | Mở rộng | Thêm `evaluateChecks(checks, phase, measureFn)`; `checkPose` gọi qua `evaluateChecks` |
| `frontend/src/utils/pose/index.ts` | Mở rộng | Export `createPoseStabilizer`, `DEFAULT_STABILIZER_CONFIG`, `evaluateChecks`, kiểu `StabilizerConfig`, `PoseStabilizer`, `MeasureOptions` |
| `frontend/src/screens/ai-trainer/pose-session.ts` | Mở rộng | Thêm tuỳ chọn `stabilizer?: StabilizerConfig \| boolean` (mặc định `false` để mọi test cũ của `createPoseSession` giữ nguyên kết quả tất định) và `use3d?: boolean` (mặc định `false`) |
| `frontend/src/screens/ai-trainer/trainer-engine.ts` | Mở rộng | `createTrainerEngine(rule, options?)` bật `stabilizer: true` mặc định cho camera live (vẫn cho phép truyền `stabilizer: false` hoặc config tuỳ chỉnh) |
| `frontend/__tests__/fe-pose-stabilizer.test.ts` | Tạo mới | Unit test & stress test nhiễu phủ toàn bộ `FPST-01`..`FPST-14` |

### 2.2. Hợp đồng kỹ thuật chi tiết của `createPoseStabilizer`

- **`StabilizerConfig` & `DEFAULT_STABILIZER_CONFIG`:**
  - `medianWindow: number` = `3` (tối thiểu `1`)
  - `emaAlpha: number` = `0.45` (trong `(0, 1]`)
  - `maxGapMs: number` = `500` (nếu `tMs - lastT >= maxGapMs`, reset bộ đệm median và EMA của khớp đó)
  - `sideSwitchMargin: number` = `0.15`
  - `sideSwitchFrames: number` = `3` (tối thiểu `1`)
  - `minRepMs: number` = `400`
  - `minViolationMs: number` = `150`
- **Các phương thức của `PoseStabilizer`:**
  1. `measureJoint(landmarks, joint, tMs, minVisibility, opts?: { use3d?: boolean }): JointMeasurement | null`:
     - **Tự nhất quán trong cùng một khung hình (`tMs`):** gọi lại cùng `(joint, tMs)` trả đúng kết quả đã cache, không cộng dồn bộ lọc hay đếm streak hai lần.
     - **Giữ bên (Side Hysteresis):** lần đầu chọn bên như `pickSide`; các khung sau chỉ đổi sang bên kia khi (a) bên hiện tại không dùng được / độ tin cậy `< minVisibility`, HOẶC (b) bên kia dẫn trước `>= sideSwitchMargin` liên tiếp đủ `sideSwitchFrames` khung hình.
     - **Lọc góc:** đẩy góc đo được (2D hoặc 3D theo `opts.use3d`, fallback 2D nếu thiếu `z`) vào cửa sổ trượt trung vị `medianWindow` rồi lọc EMA với `emaAlpha`, làm tròn nửa lên 2 chữ số thập phân giống `angleDeg`. Khi `tMs - lastT >= maxGapMs`, xoá cửa sổ & EMA trước khi cập nhật để không bị trễ sau khoảng mất dấu (và giữ tương thích với các khung thưa cách nhau `>= 500ms`).
  2. `debounceViolations(violations: readonly PoseViolation[], tMs: number): PoseViolation[]`:
     - Theo dõi thời điểm bắt đầu liên tục `startedAtMs` của từng `mistake_code` và mốc `prevFrameMs` của khung trước.
     - Mã không còn trong `violations` bị xoá khỏi trạng thái liên tục.
     - Nếu khoảng cách `dt = prevFrameMs === null ? 0 : tMs - prevFrameMs` thỏa `dt >= maxGapMs` (luồng thưa `<= 2fps`, mỗi khung đã đại diện `>= 500ms`), trả ngay các vi phạm của khung đó; ngược lại chỉ trả những vi phạm có `tMs - startedAtMs >= minViolationMs`.
  3. `filterReps(reps: readonly RepEvent[]): RepEvent[]`:
     - Loại mọi rep có `eccentric_ms + pause_bottom_ms + concentric_ms < minRepMs`, và đánh lại `rep_no` liên tiếp từ `1..N` (không biến đổi mảng đầu vào).
  4. `reset(): void`: xoá toàn bộ trạng thái bộ lọc, hysteresis, cache và debounce.

### 2.3. Hành vi tích hợp vào `pose-session.ts` & `trainer-engine.ts`

- Khi `createPoseSession({ rule, stabilizer })` bật stabilizer (`stabilizer: true` hoặc object `StabilizerConfig`):
  - Dùng `stabilizer.measureJoint(...)` cho cả khớp rep (`rule.rep.joint`) và mọi luật kiểm tra thông qua `evaluateChecks`.
  - Chạy `stabilizer.debounceViolations(rawViolations, frame.t_ms)` trước khi tính `violatingFrames`, `recordViolations`, `new_violation_codes` và `violations` trả về.
  - Dùng `stabilizer.filterReps(counter.getReps())` cho `rep_count`, `last_rep` và `rep_events` trong `finish()` (rep quá ngắn `< minRepMs` không được tính vào `rep_count` và không trả về `completed_rep`).
- `createTrainerEngine(rule, options?)` bật `stabilizer: true` mặc định. Vì các chuỗi test thưa cũ (`SEQ` trong `fe-ai-trainer-tracking.test.tsx`) có khoảng cách khung `>= 500ms` (`>= maxGapMs`) và thời lượng rep `1500–2000ms` (`>= minRepMs`), toàn bộ test `fe-ai-trainer-*` cũ PHẢI tiếp tục pass 100% mà không sửa test cũ.

## 3. Ngoài phạm vi

- Không sửa `shared/constants/pose-rules.json` hay `ai-services/`.
- Không sửa file core trong `targets.py` (`_layout.tsx`, `theme.ts`, `tsconfig.json`, `jest.config.js`, ...).
- Không sửa giao diện màn hình hay chuỗi hiển thị của `fe-ai-trainer`.
- Không thêm thư viện vào `frontend/package.json`.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/frontend-standards.md` (§5 quy chuẩn hàm/file, §6 kiểm thử)
- `docs/features/fe-pose-logic.md` (§2.4, §2.5, §2.6)
- `docs/features/fe-ai-trainer.md` (§2.2, §2.5)
- `ai-services/app/video_worker/stabilizer.py` (bản tham chiếu thuật toán phía Python)

## 5. Test cases

Mỗi test phải bắt đầu tên bằng ID tương ứng (`it('FPST-01 ...')`).

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FPST-01 | `createPoseStabilizer.measureJoint` | Chuỗi góc có 1 khung nhảy vọt ±50° ở giữa (30fps, bước 33ms) | Median-3 chặn hoàn toàn spike 1 khung, góc đầu ra không nhảy vọt quá 5° so với xu hướng |
| FPST-02 | `createPoseStabilizer.measureJoint` | Chuỗi góc rung Gaussian ±10° quanh 120° ở 30fps | Độ lệch chuẩn sau lọc nhỏ hơn rõ rệt (< 60%) so với tín hiệu thô, kết quả làm tròn 2 chữ số thập phân |
| FPST-03 | `createPoseStabilizer.measureJoint` | Khoảng trống thời gian `>= maxGapMs` (500ms) rồi góc nhảy từ 170° sang 90° | Bộ lọc reset ngay, trả đúng `90` (không bị kéo trễ từ 170°) |
| FPST-04 | `createPoseStabilizer.measureJoint` | Dao động `visibility` trái/phải nhỏ (`0.76` vs `0.85`, chênh < `0.15`) trong 10 khung | Giữ nguyên bên trái, không lật bên |
| FPST-05 | `createPoseStabilizer.measureJoint` | Bên phải dẫn `>= 0.15` liên tiếp 3 khung; hoặc bên trái tụt xuống `< minVisibility` | Đổi sang bên phải ở đúng khung thứ 3 khi dẫn bền, và đổi ngay lập tức ở khung bên trái mất hiển thị |
| FPST-06 | `createPoseStabilizer.measureJoint` | Gọi 2 lần cùng `(joint, tMs)` trong cùng một khung hình | Trả về kết quả bằng nhau tuyệt đối, không cập nhật bộ lọc hay streak hai lần |
| FPST-07 | `createPoseStabilizer.debounceViolations` | Ở 30fps (bước 33ms), vi phạm chỉ nháy 3 khung (~66ms < 150ms) rồi tắt; sau đó kéo dài 7 khung (~200ms) | Nháy 3 khung trả `[]`; kéo dài đến mốc `>= 150ms` mới trả vi phạm |
| FPST-08 | `createPoseStabilizer.debounceViolations` | Luồng khung thưa có `dt >= maxGapMs` (500ms) với vi phạm ở 1 khung | Trả vi phạm ngay trong khung đó (tương thích luồng thưa) |
| FPST-09 | `createPoseStabilizer.filterReps` | Mảng gồm 2 rep hợp lệ (1200ms, 950ms) xen kẽ 2 rep nhiễu (100ms, 350ms) | Chỉ giữ 2 rep hợp lệ và đánh lại `rep_no` thành `[1, 2]`, không biến đổi mảng đầu vào |
| FPST-10 | `createPoseStabilizer.reset` | Đã tích luỹ bộ lọc, hysteresis và debounce, gọi `reset()` rồi nạp chuỗi mới | Trạng thái sạch như bộ lọc mới khởi tạo |
| FPST-11 | `measureJoint` (`use3d`) | Điểm có `z` tạo góc 3D khác rõ góc 2D; và trường hợp điểm thiếu `z` khi truyền `{ use3d: true }` | Trả đúng góc 3D khi đủ `z`, tự fallback về góc 2D an toàn (không trả `null`) khi thiếu `z` |
| FPST-12 | `createPoseSession` (stress nhiễu 30fps) | Chuỗi 5 rep squat 30fps cộng nhiễu Gaussian ±9°, 6 spike ±50° và 1 khung gù lưng giả | Bản `stabilizer: true` đếm đúng **5 rep** và `correct_form_pct === 100`, trong khi bản `stabilizer: false` bị lệch rep / dính lỗi giả |
| FPST-13 | `createPoseSession` (mất khung + lỗi thật) | Chuỗi 4 rep squat 30fps có 20% khung `landmarks = []` và 1 đoạn gù lưng thật kéo dài 300ms | Bản `stabilizer: true` vẫn đếm đúng **4 rep** và ghi nhận đúng 1 issue `SQUAT_BACK_ROUNDING` |
| FPST-14 | `createTrainerEngine` & tương thích ngược | `createTrainerEngine(TR)` xử lý chuỗi 30fps có spike + nháy lỗi 1 khung, VÀ toàn bộ suite `fe-ai-trainer-*` & `fe-pose-*` cũ | `createTrainerEngine` mặc định lọc sạch spike & nháy lỗi 1 khung; 100% test cũ pass không cần sửa |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

- Không sửa bất kỳ file test nào đã có trong `frontend/__tests__/`.
- Giữ nguyên chuẩn kích thước `frontend-standards.md` §5: file `<= 300` dòng, hàm `<= 40` dòng, `<= 4` tham số, lồng `<= 3`, complexity `<= 10`. Nếu `measureJoint` cần 5 tham số thì gom vào object options để không vượt ngưỡng 4 tham số.
- Dùng `tMs` truyền vào hoàn toàn tất định, tuyệt đối không gọi `Date.now()` bên trong `stabilizer.ts`.
