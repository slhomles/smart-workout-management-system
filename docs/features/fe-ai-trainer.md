---
module: fe-ai-trainer
branch: feat/add-ai-pose-trainer
commit_scope: fe-ai-trainer
owner: phuc
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: yes
---

# Module: FE AI chỉnh tư thế & đếm rep bằng camera

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module dựng màn **Camera AI cho một bài tập** trên app React Native (Expo, dev build). Màn này phục vụ **chức năng số 5 "Chỉnh tư thế luyện tập", Option 1A** và phần đếm rep, đo tempo trên điện thoại của **chức năng số 6** trong "Mô tả dự án". Màn ghép camera, MediaPipe Pose và logic thuần đã có ở `src/utils/pose` (module `fe-pose-logic`), rồi lưu kết quả qua `/workout-sessions` và `/ai/pose-analyses`.

| Bước (Mô tả dự án) | Màn hình / hành vi |
|---|---|
| §5 bước 1 "Thiết lập": chọn bài, bấm "Bắt đầu tập với AI", khởi động camera và nạp model | Màn giới thiệu, nút `GradientButton` "Bắt đầu tập với AI", xin quyền camera, mở `PoseCamera` |
| §5 bước 2 "Căn chỉnh": đủ điều kiện thì hiện khung viền xanh lá và đếm ngược 3-2-1 | Giai đoạn `aligning`: `isBodyInFrame` cộng `nextAlignment` (3 giây). Có chữ "Đã thấy toàn thân" đi kèm viền, không chỉ dùng màu |
| §5 bước 3: vẽ khung xương theo thời gian thực | `SkeletonOverlay` (`react-native-svg`, đã có) vẽ các đoạn của `skeletonSegments` |
| §5 bước 4: đoạn sai chuyển đỏ, phát cảnh báo ngay | Đoạn có `is_violation` tô `flame`, banner chữ tên lỗi (`catalog.exercise_mistakes.title`), rung (`Vibration` của `react-native`). Tiếng bíp: Q3 |
| §5 bước 5: bấm "Dừng", lưu log % đúng form | Nút "Dừng", màn tổng kết, `POST /ai/pose-analyses` (`correct_form_pct`) |
| §6 bước 1–4: bộ đếm Rep = 0, FSM, tempo, rung khi xong mỗi rep | `createPoseSession` (bọc `createRepCounter`, `checkPose`). Số rep cỡ `number`, dòng tempo "Xuống x s • Lên y s" |
| §6 bước 5: kết thúc hiệp, tự điền rep, mức tạ, tempo vào sổ tập | Màn tổng kết ở chế độ hiệp: ô "Mức tạ" điền sẵn, nút "Lưu hiệp" gọi `POST /workout-sessions/{id}/exercises/{se}/sets` với `source = "ai_realtime"` và `rep_events` (server tự điền `reps`, tính `tempo`) |

Hiện trạng code (đã kiểm tra):
- **Đã có, dùng lại, KHÔNG viết lại:**
  - `src/utils/pose` (`fe-pose-logic` đã merge): `POSE_RULES`, `getPoseRules`, `canUseAiTrainer`, `toPixelLandmarks`, `measureJoint`, `checkPose`, `createRepCounter`, `phaseOf`, `summarizeTempo`, `correctFormPct`, `LANDMARK_INDEX`, các kiểu trong `src/types/pose.ts` (`Landmark`, `RepEvent`, `PoseViolation`, `ExerciseRule`, `TempoSummary`…). `shared/constants/pose-rules.json` có 6 bài và `frontend/metro.config.js` đã có.
  - core (chỉ dùng, KHÔNG sửa): `src/services/api/client.ts` (`api`), `src/services/api/errors.ts` (`getErrorCode`, `getErrorMessage`, `NETWORK_ERROR`), `src/styles/theme.ts`.
  - hook: `useMe` (`src/hooks/auth/useMe.ts`); `useExerciseDetail(slug)` (`src/hooks/exercise-wiki/useExerciseDetail.ts`, `GET /exercises/{slug}`, key `['exercises','detail',slug]`); `useWorkoutSession(id)` và `workoutSessionQueryKey` (`src/hooks/workout/useWorkoutSession.ts`).
  - store: `useActiveWorkout` (`src/store/active-workout.ts`: `sessionId`, `targets`, `startRest`).
  - tiện ích: `formatNumber`, `formatDate` (`src/utils/format.ts`); `kgToLb` (`src/utils/units.ts`); `parseSetInput`, `WEIGHT_ERROR` (`src/screens/workout/set-logic.ts`); `todayKey` (`src/screens/workout/workout-format.ts`); `screenErrorMessage` (`src/screens/profile/screen-error.ts`).
  - component chung `src/components/common/`: `Screen`, `AppText`, `GradientButton`, `CountdownRing`, `StatCard`, `TextField`, `LoadingState`, `ErrorState`, `EmptyState`.
  - Kiểu `ExerciseDetail`, `ExerciseMistake` (`id`, `code`, `title`) ở `src/types/exercise-wiki.ts`; `WorkoutSession`, `SessionExercise`, `ExerciseSetDetail` ở `src/types/workout.ts`.
- **Điểm vào đã có:** `src/screens/exercise-wiki/DetailContent.tsx` đã gọi `router.push('/ai-trainer/' + slug)` khi `supports_ai_tracking`. Route `src/app/ai-trainer/` **chưa có**, `src/screens/ai-trainer/` chỉ có `.gitkeep`.
- **Chưa có:** nút AI trên màn đang tập (`fe-workout` Q7), service hoặc kiểu cho `/ai/pose-analyses`, kiểu body hiệp `source = "ai_realtime"` (`CreateSetRequest` của `fe-workout` chỉ cho `manual`).
- **Backend** (đã đọc code):
  - `POST /api/v1/ai/pose-analyses` (`ai:use`) nhận `CreatePoseAnalysisRequest`: `set_id` bắt buộc, tức hiệp phải được tạo trước.
  - `POST /api/v1/workout-sessions/{id}/exercises/{se}/sets` (`workout:manage_own`, hiệp AI cần thêm `ai:use`) nhận `rep_events` khi `source ≠ manual` và tự điền `reps`.
  - `GET /api/v1/ai/pose-analyses` có lọc `exercise_id`, `mode`, `limit`.
- `package.json` **chưa có** thư viện camera hay MediaPipe.

## 2. Phạm vi

### 2.1. Màn hình (theo `frontend-standards.md` §8.3, dòng "(từ bài tập)" và "Đang tập")

| Màn hình (file trong `src/screens/`) | Route (`src/app/`) | Ảnh mẫu (`docs/ui-refs/home-workout/`) | Endpoint backend (qua `api`, base `/api/v1`) và quyền |
|---|---|---|---|
| Camera AI `ai-trainer/AiTrainerScreen.tsx`. Một route, 5 giai đoạn: `intro` → `camera` (xin quyền) → `aligning` → `tracking` → `summary`. Tách component con trong `ai-trainer/` | `ai-trainer/[slug].tsx` → `/ai-trainer/{slug}`. Query tuỳ chọn `session_id`, `session_exercise_id` (có **cả hai** thì là chế độ hiệp, ngược lại là chế độ tự do) | `09-workout-ready.jpg` (chữ lớn, `CountdownRing`, số `number`), `10-workout-rest.jpg` (khối toàn màn nền `primary`, nút ở nửa dưới), `11-report-history-weight.jpg` (`StatCard` ở tổng kết) | `GET /auth/me` (qua `useMe`). `GET /exercises/{slug}` (qua `useExerciseDetail`, `exercise:read`). `GET /ai/pose-analyses?exercise_id&mode=realtime_edge&limit=1` (`ai:use`). Chế độ hiệp: `GET /workout-sessions/{id}` (qua `useWorkoutSession`), `POST /workout-sessions/{id}/exercises/{se}/sets` (`workout:manage_own` + `ai:use`), `POST /ai/pose-analyses` (`ai:use`) |
| Nút vào AI trên màn đang tập: `ai-trainer/AiTrainerButton.tsx`, đặt vào `workout/WorkoutSessionScreen.tsx` | (không có route mới) | `09-workout-ready.jpg` (README ui-refs: "Đồ án thêm nút 'AI đếm rep và chỉnh tư thế'") | Không gọi API; đọc `useMe` |

- Route mỏng: `src/app/ai-trainer/[slug].tsx` = `export { default } from '@/screens/ai-trainer/AiTrainerScreen';`.
- `src/app/ai-trainer/_layout.tsx` giống hệt `src/app/workout/_layout.tsx`: `Redirect href="/login"` khi `AUTH_REQUIRED && status === 'signedOut'`, còn lại là `Stack screenOptions={{ headerShown: false }}`.
- **Ngoại lệ sửa file của feature khác** (chỉ chỗ này; căn cứ §8.3 ghi "`fe-workout` (+ `fe-ai-trainer`)" và `fe-workout` Q7): thêm đúng 1 dòng import và 1 dòng JSX `<AiTrainerButton sessionId={session.id} exercise={current} />` vào `SessionContent` của `src/screens/workout/WorkoutSessionScreen.tsx`, ngay sau `SetTable`. KHÔNG sửa file nào khác của `workout/`, `exercise-wiki/`, và KHÔNG sửa test của module khác. Nếu test `fe-workout-*` vỡ vì nút mới thì dừng lại và báo.

### 2.2. Luồng bắt buộc

**Đọc params:** `useLocalSearchParams<{ slug: string; session_id?: string; session_exercise_id?: string }>()`. `isSessionMode = !!session_id && !!session_exercise_id`.

**Quyền** (doc 04 §7 ý 7; chỉ dựa vào `me.permissions`):
- `useMe` đang tải thì hiện `LoadingState`. `useMe` lỗi thì hiện `ErrorState` với `screenErrorMessage(err)` và "Thử lại".
- Thiếu `ai:use`: hiện `EmptyState` "Bạn không có quyền dùng AI chỉnh tư thế" và nút "Quay lại". KHÔNG gọi `getExercise`, `listPoseAnalyses`, `getSession`.
- Chế độ hiệp mà thiếu `workout:manage_own`: hiện `EmptyState` "Bạn không có quyền ghi buổi tập". KHÔNG gọi `getSession`.

**Giai đoạn `intro`:**
- Dữ liệu bài: `useExerciseDetail(slug)`.
  - Đang tải: `LoadingState`.
  - Lỗi `exercise_not_found`: `EmptyState` "Không tìm thấy bài tập" kèm nút "Quay lại".
  - Lỗi khác: `ErrorState` với `screenErrorMessage(err)` và "Thử lại" (gọi `refetch`).
- `canUseAiTrainer(detail)` là `false` (không có `supports_ai_tracking` hoặc không có luật): `EmptyState` "Bài này chưa hỗ trợ AI chỉnh tư thế". Không có nút bắt đầu, không gọi `listPoseAnalyses`.
- Chế độ hiệp: `useWorkoutSession(session_id)`, tìm `se` có `id === session_exercise_id`.
  - Lỗi `workout_session_not_found`: "Không tìm thấy buổi tập".
  - Không có `se`, hoặc `se.exercise.slug !== slug`: "Không tìm thấy bài trong buổi tập".
  - `status ≠ in_progress`: "Buổi tập đã kết thúc, không ghi thêm được".
  - Lỗi khác: `ErrorState` kèm "Thử lại".
  - Ba trường hợp đầu không hiện nút bắt đầu.
  - Hợp lệ thì hiện "Hiệp {nextSetNo}", với `nextSetNo` = (`set_no` lớn nhất trong `se.sets`, rỗng thì 0) + 1.
- Nội dung:
  - tên bài `detail.name`;
  - hướng dẫn cố định "Đặt điện thoại ngang người, lùi lại để thấy toàn thân";
  - dòng "lần trước" từ `useLastPoseAnalysis(detail.id)` = `listPoseAnalyses({ exercise_id, mode: 'realtime_edge', limit: 1 })`:
    - có phần tử: `lastAnalysisLine(data[0])`;
    - `data = []`: "Chưa có lần phân tích nào";
    - lỗi: "Chưa tải được lần phân tích trước" (không chặn nút bắt đầu);
    - đang tải: không hiện dòng này;
  - `GradientButton` "Bắt đầu tập với AI" → giai đoạn `camera`.

**Giai đoạn `camera`** (`useCameraAccess()` của `camera/`):
- `checking`: `LoadingState`.
- `denied`: "Cần quyền camera để AI đếm rep và chỉnh tư thế", nút "Cấp quyền camera" (gọi `request`) và "Mở cài đặt" (gọi `openSettings`). KHÔNG render `PoseCamera`.
- `granted`: render `PoseCamera` (`facing` mặc định `'front'`, `isActive = true`) và chuyển sang `aligning`.
- `PoseCamera` gọi `onError`: hiện `ErrorState` "Không mở được camera" kèm "Thử lại" (mount lại camera).

**Giai đoạn `aligning`.** Mỗi `PoseFrame`:
- `px = toPixelLandmarks(frame.landmarks, frame.width, frame.height)`;
- `isReady = isBodyInFrame(rule, px, POSE_RULES.min_visibility)`;
- `alignment = nextAlignment(prev, isReady, frame.t_ms)`.

Hiển thị:
- có landmark: vẽ khung xương ngay, cả khi chưa đủ điều kiện, để người tập biết AI đang chạy (`fe-camera-framing.md` §2.4);
- chưa sẵn sàng: "Lùi lại để toàn thân lọt vào khung hình", kèm dòng phụ nói rõ lý do (`fe-camera-framing.md` §2.4);
- sẵn sàng: viền xanh, chữ "Đã thấy toàn thân" và `CountdownRing` với `remaining = seconds_left`, `total = ALIGN_COUNTDOWN_SECONDS` (3).

Khung có `is_done = true` là khung đầu tiên đưa vào `createPoseSession`; từ khung đó màn sang `tracking`.

**Giai đoạn `tracking`.** Mỗi khung gọi `session.processFrame(frame)`. Hiển thị:
- số rep `String(rep_count)` cỡ `number`, kèm nhãn "rep";
- dòng tempo `formatTempoLine(last_rep)` sau khi có rep đầu (`last_rep` là `RepEvent` gần nhất);
- khung xương `skeletonSegments(px, violations, { minVisibility, width, isMirrored: facing === 'front' })`;
- banner cảnh báo khi `violations` khác rỗng: tên lỗi (`title` tra từ `detail.mistakes` theo `mistake_code`, không có thì hiện `mistake_code`) cùng icon. Khi một rep thiếu biên độ hoàn tất có `partial_mistake_code`, banner hiện tên lỗi đó cho tới khi rep kế tiếp hoàn tất;
- rung: `Vibration.vibrate(REP_VIBRATION_MS)` (80) mỗi khi `completed_rep ≠ null`; `Vibration.vibrate(WARNING_VIBRATION_MS)` (300) khi `new_violation_codes` khác rỗng hoặc `partial_mistake_code ≠ null`;
- nút icon "Đổi camera" (đổi `facing`), nút icon "Quay lại", nút "Dừng" ở nửa dưới màn.

Bấm "Dừng": `result = session.finish(Date.now())`, đặt `isActive = false`, sang `summary`. Bấm "Quay lại" khi đang `tracking`: hiện khung xác nhận (mục "Bỏ kết quả").

**Giai đoạn `summary`:**
- `StatCard`: "{rep_count} rep"; "{formatFormPct(correct_form_pct)} đúng form" ("—" khi `null`); "Đủ biên độ {formatNumber(tempo.full_rom_pct, 1)} %".
- Dòng "Tempo TB: " + `formatTempoLine({ eccentric_ms: tempo.avg_eccentric_ms, concentric_ms: tempo.avg_concentric_ms })`.
- Danh sách lỗi gộp theo `mistake_code`, theo thứ tự xuất hiện đầu tiên: "{title} • {số lần} lần". Không có lỗi thì hiện "Không phát hiện lỗi tư thế".
- `rep_count = 0`: chỉ hiện "Chưa đếm được rep nào, hiệp không được lưu" và nút "Tập lại". Không có ô mức tạ, không có "Lưu hiệp", không gọi API.
- **Chế độ tự do:** hiện "Kết quả chưa được lưu. Mở AI từ một hiệp trong buổi tập để lưu vào sổ tập." cùng nút "Tập lại" và "Quay lại". KHÔNG gọi API ghi. (Đã thay bởi `fe-ai-free-save.md`: có `workout:manage_own` thì có "Lưu hiệp"; thiếu quyền mới giữ thông báo này.)
- **Chế độ hiệp:**
  - `TextField` "Mức tạ", `suffix` "kg" hoặc "lb" theo `me.unit_system`. Điền sẵn từ `aiWeightPrefill(se, target)`, với `target = useActiveWorkout.sessionId === session_id ? targets[session_exercise_id] : null`. Imperial thì hiện `formatNumber(kgToLb(kg))`. Không có giá trị thì để trống.
  - Nút "Lưu hiệp".

**Lưu hiệp** (`useSaveAiSet`, gọi tuần tự):
1. Đọc mức tạ bằng `parseSetInput({ reps: String(rep_count), weight, duration: '', isDuration: false, unit })`.
   - Kết quả `{ error }`: hiện lỗi đó (`WEIGHT_ERROR`) dưới ô và không gọi API.
   - Ngược lại `weight_kg = body.weight_kg` (có thể `undefined`).
2. `createAiSet(session_id, session_exercise_id, buildAiSetRequest({ rep_events: result.rep_events, weight_kg }))`.
   - Lỗi: hiện thông điệp theo bảng 2.4, giữ nguyên tổng kết, cho bấm lại "Lưu hiệp".
3. `createPoseAnalysis(buildPoseAnalysisRequest({ set_id: set.id, result, mistakes: detail.mistakes, analyzed_at: new Date(result.stopped_at_ms).toISOString() }))`.
   - Lỗi: hiện "Đã lưu hiệp nhưng chưa lưu được phân tích tư thế" và dòng `screenErrorMessage(err)`, kèm nút "Thử lại". "Thử lại" **chỉ** gọi lại bước 3 với cùng `set_id`, KHÔNG tạo hiệp lần hai.
4. Sau bước 2 thành công (dù bước 3 lỗi):
   - `invalidateQueries({ queryKey: workoutSessionQueryKey(session_id) })`;
   - nếu `target?.rest_seconds` > 0 thì `useActiveWorkout.getState().startRest(target.rest_seconds, Date.now())`, giống hiệp nhập tay của `fe-workout`.
5. Sau bước 3 thành công: `invalidateQueries({ queryKey: ['ai','pose-analyses'] })`, hiện "Đã lưu hiệp {set.set_no}" và nút "Về buổi tập" (`router.back()`).

Trong lúc chờ, nút "Lưu hiệp" (hoặc "Thử lại") bị `disabled`, có `accessibilityState={{ disabled: true }}` và không gửi lần hai (chặn bằng ref như `useSetActions`).

**Bỏ kết quả** (thao tác phá huỷ, §10.2):
- Áp dụng khi bấm "Tập lại", hoặc "Quay lại" lúc đang `tracking` hay `summary` mà hiệp chưa lưu.
- Hiện khung trong màn: "Bỏ kết quả hiệp này?" với nút "Bỏ kết quả" và "Ở lại".
  - "Bỏ kết quả" trong trường hợp "Tập lại": về `aligning` với session mới (`rep_count` 0). Trong trường hợp "Quay lại": `router.back()`.
  - "Ở lại": đóng khung.
- Đã lưu (bước 2 thành công) thì "Quay lại" gọi `router.back()` ngay, không hỏi.

**Nút vào AI trên màn đang tập** (`AiTrainerButton({ sessionId, exercise }: { sessionId: string; exercise: ExerciseView | undefined })`):
- Hiện khi đủ cả ba điều kiện:
  - `exercise` khác `undefined` và `canUseAiTrainer(exercise.item.exercise)`;
  - `useMe().data?.permissions` có `ai:use`;
  - còn ít nhất một hàng `exercise.rows` có `logged === null`.
- Nút có chữ "AI đếm rep và chỉnh tư thế", `accessibilityRole="button"`. Bấm thì `router.push('/ai-trainer/' + slug + '?session_id=' + sessionId + '&session_exercise_id=' + exercise.item.id)`.

### 2.3. Hàm thuần, service, kiểu, hook (tên cố định để test thống nhất)

**Kiểu** `src/types/ai-trainer.ts` (snake_case; khớp `backend/app/schemas/pose_analysis.py`, `workout.py`):
- `PoseFrame` = `{ t_ms: number; landmarks: Landmark[]; width: number; height: number }`. `landmarks` là 33 landmark MediaPipe chuẩn hoá, hoặc `[]` khi không thấy người.
- `PostureIssueInput` = `{ mistake_id: number; rep_no: number | null; offset_ms: number; severity: Severity; measured_angle_deg: number | null }`.
- `CreatePoseAnalysisRequest` = `{ set_id: number; model_name: string; model_version: string; correct_form_pct: number; detected_rep_count: number; analyzed_at: string; issues: PostureIssueInput[] }`.
- `PostureIssue` = `PostureIssueInput` + `id: number`, `frame_index: number | null`.
- `PoseAnalysis`: `id` (string), `set_id` (number), `session_id` (string), `exercise_id` (number), `exercise_name`, `mode` (`'realtime_edge' | 'video_server'`), `model_name`, `model_version`, `overall_score`, `correct_form_pct`, `detected_rep_count` (`number | null`), `feedback_summary`, `keypoints_media_id`, `video_job_status` (`string | null`), `result_video_media_id`, `issue_count`, `critical_issue_count`, `analyzed_at` (`string | null`), `created_at`, `issues: PostureIssue[]`.
- `ListPoseAnalysesParams` = `{ set_id?: number; exercise_id?: number; mode?: 'realtime_edge' | 'video_server'; limit?: number; cursor?: string }`.
- `CreateAiSetRequest` = `{ set_type: 'working'; source: 'ai_realtime'; weight_kg?: number; rep_events: RepEvent[] }`.
- `DetectedIssue` = `{ mistake_code: string; rep_no: number | null; offset_ms: number; severity: Severity; measured_angle_deg: number | null }`.
- `FrameResult` = `{ is_body_visible: boolean; state: RepState; phase: Phase | null; rep_count: number; completed_rep: RepEvent | null; last_rep: RepEvent | null; partial_mistake_code: string | null; violations: PoseViolation[]; new_violation_codes: string[] }`.
- `PoseSessionResult` = `{ rep_count: number; rep_events: RepEvent[]; tempo: TempoSummary | null; evaluated_frames: number; violating_frames: number; correct_form_pct: number | null; issues: DetectedIssue[]; stopped_at_ms: number }`.

**Service** `src/services/ai-trainer.ts` (mọi hàm trả `res.data`):

| Hàm | Gọi | Trả về |
|---|---|---|
| `createAiSet(sessionId, sessionExerciseId, body)` | `api.post('/workout-sessions/' + sessionId + '/exercises/' + sessionExerciseId + '/sets', body)` | `ExerciseSetDetail` |
| `createPoseAnalysis(body)` | `api.post('/ai/pose-analyses', body)` | `PoseAnalysis` |
| `listPoseAnalyses(params)` | `api.get('/ai/pose-analyses', { params })` | `Page<PoseAnalysis>` |

**Hook** `src/hooks/ai-trainer/`:
- `useLastPoseAnalysis(exerciseId: number | undefined)`: key `['ai','pose-analyses', exerciseId]`, `enabled` khi `exerciseId !== undefined` và có `ai:use`.
- `useSaveAiSet`: mutation theo mục 2.2 "Lưu hiệp".

**Camera** `src/screens/ai-trainer/camera/` (thư mục **duy nhất** được import thư viện native camera/MediaPipe; `index.ts` re-export):
- `PoseCamera(props: { facing: 'front' | 'back'; isActive: boolean; onPose: (frame: PoseFrame) => void; onError: (message: string) => void })`. Chạy Pose Landmarker trên frame processor rồi gọi `onPose` trên luồng JS, toạ độ theo khung dọc (portrait) đã xoay đúng chiều.
- `useCameraAccess(): { status: 'checking' | 'granted' | 'denied'; request: () => Promise<void>; openSettings: () => void }`.
- Màn import từ `@/screens/ai-trainer/camera` để test mock được nguyên module. Hai file này giữ mỏng (≤ 80 dòng mỗi file), không chứa logic nghiệp vụ.

**Hàm thuần** (`src/screens/ai-trainer/`):

| Hàm / hằng | File | Hành vi |
|---|---|---|
| `ALIGN_COUNTDOWN_SECONDS = 3` | `constants.ts` | Mô tả dự án §5 bước 2 "đếm ngược 3-2-1" |
| `REP_VIBRATION_MS = 80`, `WARNING_VIBRATION_MS = 300` | `constants.ts` | Thời lượng rung (hằng UX, không phải số liệu tập luyện) |
| `POSE_MODEL_NAME = 'mediapipe_blazepose'`, `POSE_MODEL_VERSION` | `constants.ts` | Tên theo ví dụ `CreatePoseAnalysisRequest`. Version là chuỗi 1–50 ký tự lấy theo model hoặc thư viện thật đã dùng |
| `nextAlignment(prev: { ready_since_ms: number \| null }, isReady: boolean, t_ms: number)` | `alignment.ts` | Trả `{ ready_since_ms, seconds_left, is_done }`:<br>- `isReady = false`: `{ null, null, false }`;<br>- `isReady` và `prev.ready_since_ms = null`: `ready_since_ms = t_ms`;<br>- `elapsed = t_ms − ready_since_ms ≥ 3000`: `seconds_left 0`, `is_done true`;<br>- ngược lại `seconds_left = ceil((3000 − elapsed) / 1000)` |
| `isBodyInFrame(rule, pxLandmarks, minVisibility)` | `alignment.ts` | `true` khi và chỉ khi `measureJoint(rep.joint)` và `measureJoint` của **mọi** `checks[i].joint` đều khác `null` |
| `skeletonSegments(px, violations, { minVisibility, width, isMirrored })` | `skeleton.ts` | 12 đoạn cố định: mỗi bên `shoulder–elbow`, `elbow–wrist`, `shoulder–hip`, `hip–knee`, `knee–ankle`, cộng `shoulder trái–phải`, `hip trái–phải`. Bỏ đoạn có đầu mút ngoài mảng, `visibility < minVisibility` hoặc toạ độ không hữu hạn (thiếu `visibility` thì coi là 1). Mỗi đoạn là `{ key, x1, y1, x2, y2, is_violation }`, `key` dạng `left:shoulder-hip` hoặc `cross:shoulder`. `isMirrored` thì `x' = width − x`. `is_violation` khi một vi phạm cùng `side` có hai khớp liền nhau trong `joint` (a–b hoặc b–c, không xét thứ tự) trùng hai đầu đoạn; đoạn `cross` luôn `false` |
| `createPoseSession({ rule, minVisibility? })` | `pose-session.ts` | Trả `{ processFrame(frame): FrameResult; finish(stopped_at_ms): PoseSessionResult }`. Xem mục 2.5 |
| `buildAiSetRequest({ rep_events, weight_kg })` | `requests.ts` | `{ set_type: 'working', source: 'ai_realtime', rep_events }`, thêm `weight_kg` khi khác `undefined`. KHÔNG có key `reps` |
| `buildPoseAnalysisRequest({ set_id, result, mistakes, analyzed_at })` | `requests.ts` | `{ set_id, model_name, model_version, correct_form_pct, detected_rep_count: result.rep_count, analyzed_at, issues }`:<br>- `issues` = `result.issues` đã đổi `mistake_code` sang `mistake_id` theo `mistakes[].code`; mã không có trong `mistakes` thì bỏ;<br>- giữ thứ tự `offset_ms` tăng dần, tối đa 500 phần tử đầu;<br>- `offset_ms` làm tròn thành số nguyên không âm (`Math.max(0, Math.round(…))`): backend khai báo `int`, còn `t_ms` lấy từ `performance.now()` có phần lẻ, gửi nguyên thì bị `422 validation_error` (sửa 20/12/2026);<br>- KHÔNG có `overall_score`, `feedback_summary`, `frame_index`, `mode` (mục 6 ý 7) |
| `aiWeightPrefill(se: SessionExercise, target: PlanExerciseTarget \| null)` | `requests.ts` | `weight_kg` của hiệp có `set_no` lớn nhất trong `se.sets`, khi khác `null`. Không có thì `target?.target_weight_kg ?? null` |
| `formatTempoLine({ eccentric_ms, concentric_ms })` | `ai-format.ts` | `"Xuống " + formatNumber(eccentric_ms/1000, 1) + " s • Lên " + formatNumber(concentric_ms/1000, 1) + " s"` |
| `formatFormPct(pct: number \| null)` | `ai-format.ts` | `null` thì `"—"`, ngược lại `formatNumber(pct, 1) + " %"` |
| `lastAnalysisLine(a: PoseAnalysis)` | `ai-format.ts` | `"Lần trước: " + formatFormPct(correct_form_pct) + " đúng form"`. Thêm `" • {detected_rep_count} rep"` khi khác `null`. Thêm `" • " + formatDate(todayKey(new Date(analyzed_at ?? created_at)))` |

### 2.4. Thông điệp lỗi khi lưu (rẽ nhánh theo `getErrorCode`, chỉ mã đã đăng ký ở `Claude_api_respone.md` §10)

| Lời gọi | `error.code` | Thông điệp |
|---|---|---|
| `createAiSet` | `session_not_in_progress` | "Buổi tập đã kết thúc, không ghi thêm được" |
| `createAiSet` | `session_exercise_not_found` | "Không tìm thấy bài trong buổi tập" |
| `createAiSet` | `workout_session_not_found` | "Không tìm thấy buổi tập" |
| `createAiSet`, `createPoseAnalysis` | `permission_denied` | "Bạn không có quyền thực hiện thao tác này" (qua `screenErrorMessage`) |
| `createAiSet`, `createPoseAnalysis` | `validation_error`, `exercise_set_not_found`, mã khác | `screenErrorMessage(err)` (message server) |
| cả hai | lỗi mạng (`network_error`) | "Không kết nối được máy chủ" |

### 2.5. `createPoseSession`

- `rule` là `ExerciseRule`, `minVisibility` mặc định `POSE_RULES.min_visibility`. Bên trong dùng **một** `createRepCounter(rule.rep)`.
- **Mỗi khung:**
  1. `px = toPixelLandmarks(landmarks, width, height)`. `landmarks = []` thì `px = []`.
  2. `m = measureJoint(px, rule.rep.joint, minVisibility)`.
  3. `m = null`: KHÔNG gọi `counter.update`, trả trạng thái hiện tại với `is_body_visible false`, `completed_rep null`, `partial_mistake_code null`, `violations []`, `new_violation_codes []`. Khung này không tính là khung được đánh giá.
  4. `t0` = `t_ms` của khung đầu tiên có `m ≠ null`.
  5. `u = counter.update({ t_ms, angle_deg: m.angle_deg })`, `violations = checkPose(rule, px, u.phase, minVisibility)`.
- **Khung được đánh giá:** `m ≠ null` và `u.phase ≠ null`. **Khung vi phạm:** khung được đánh giá có `violations` khác rỗng.
- **`new_violation_codes`:** mã có trong `violations` của khung này nhưng không có trong `violations` của khung có `m ≠ null` liền trước.
- **Ghi lỗi (`DetectedIssue`):**
  - Mỗi vi phạm có `rep_no = u.rep_count + 1` (rep đang làm) được ghi **một lần** cho mỗi cặp (`mistake_code`, `rep_no`), ở khung đầu tiên gặp cặp đó: `offset_ms = t_ms − t0`, `severity`, `measured_angle_deg`.
  - Rep thiếu biên độ hoàn tất có `u.partial_mistake_code ≠ null` thì ghi `{ mistake_code: partial_mistake_code, rep_no: completed_rep.rep_no, offset_ms: t_ms − t0, severity: 'warning', measured_angle_deg }`. `measured_angle_deg` là `min_joint_angle_deg` nếu `rep.start = 'extended'`, ngược lại là `max_joint_angle_deg`.
- **`last_rep`:** phần tử cuối của `counter.getReps()`, hoặc `null`.
- **`finish(stopped_at_ms)`:**
  - `rep_events = counter.getReps()`, `tempo = summarizeTempo(rep_events)`;
  - `correct_form_pct = correctFormPct(evaluated, violating)`;
  - `issues` sắp `offset_ms` tăng dần; lỗi có `rep_no > rep_count` thì đổi `rep_no` thành `null`;
  - kèm `stopped_at_ms`.

## 3. Ngoài phạm vi

- Huấn luyện hay đổi model; thêm luật hoặc đổi ngưỡng trong `pose-rules.json`; sửa `src/utils/pose` (thuộc `fe-pose-logic`).
- Option 1B (tải video lên, `/ai/video-jobs`): thuộc `fe-video-analysis`.
- Đổi điều kiện nút "Tập với AI" ở chi tiết bài tập: file của `fe-exercise-wiki`, Q1. Màn này tự xử lý bài không có luật bằng `EmptyState`.
- Tiếng bíp (Q3), giữ màn hình sáng (Q4), ghi hiệp AI ở chế độ tự do (Q2), sửa hiệp đã lưu (PATCH), `overall_score`/`feedback_summary` (mục 6 ý 7), `GET`/`DELETE /ai/pose-analyses/{id}`.
- Sửa file core (`src/services/api/`, `theme.ts`, `jest.config.js`, `jest.setup.ts`, `eslint.config.js`, `tsconfig.json`, các layout core); sửa backend, DB, seed.
- Kiểm chứng hiển thị thật, độ trễ, chiều xoay khung hình và độ chính xác đếm rep trên điện thoại: owner thử tay (`frontend-standards.md` §7). Agent chỉ kiểm logic và build.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/frontend-standards.md` (toàn bộ). Đặc biệt:
  - §2: thư mục `ai-trainer`, file core;
  - §3: `res.data`, `getErrorCode`, snake_case, ID;
  - §5: ngưỡng kích thước;
  - §6: ID ở đầu tên test, mock service;
  - §8.3: dòng "(từ bài tập)" và "Đang tập";
  - §10.
- `docs/ui-refs/home-workout/README.md`, mở ảnh `09-workout-ready.jpg`, `10-workout-rest.jpg`, `11-report-history-weight.jpg`. Áp dụng:
  - **Intro**: `Screen`, tiêu đề `title`, hướng dẫn `body`, dòng "lần trước" `meta`; `GradientButton` ở cuối, trong tầm ngón cái.
  - **Aligning / tracking**: camera phủ toàn màn. Overlay SVG dùng `viewBox="0 0 {width} {height}"` và `preserveAspectRatio="xMidYMid slice"` để khớp preview kiểu cover.
    - Đoạn xương bình thường màu `primary`, đoạn sai màu `flame`. Viền căn chỉnh xanh khi sẵn sàng, luôn kèm chữ "Đã thấy toàn thân" vì màu không là tín hiệu duy nhất (§10.1).
    - `CountdownRing` ở giữa như ảnh 09. Số rep cỡ `number` (ảnh 09, 10), chữ trắng trên dải nền tối mờ lấy từ token để đủ tương phản (§10.1).
    - Banner lỗi nền `flame`, có icon `@expo/vector-icons` cùng chữ.
    - Nút icon "Quay lại", "Đổi camera" tròn mờ ở trên, vùng chạm ≥ 44 pt (`hitSlop`), trong `useSafeAreaInsets`. Nút "Dừng" là `pill` cao 56 ở nửa dưới (§10.2, §10.3).
  - **Summary**: `StatCard` như ảnh 11 (bỏ kcal). `TextField` "Mức tạ" `keyboardType="decimal-pad"`, có `KeyboardAvoidingView` (§10.3). Danh sách lỗi gộp có số phần tử nhỏ (≤ số mã lỗi của bài) nên được dùng `View`; KHÔNG dùng `ScrollView` + `.map()` cho dữ liệu không cố định (§10.6). Có phản hồi khi lưu thành công (§10.5). Khung xác nhận "Bỏ kết quả" (§10.2).
  - Tôn trọng `AccessibilityInfo.isReduceMotionEnabled`: tắt hoạt ảnh viền và nhịp đập, số đếm ngược vẫn hiện (§10.5). Có chế độ tối (§10.4).
- `AGENT_RESOURCES.md` §0 (không bịa số liệu tập luyện), §3.1 (giá trị điền sẵn chưa tính là đã làm; đồng hồ nghỉ lưu deadline), §4 (MediaPipe Pose Landmarker: 33 landmark, toạ độ chuẩn hoá, `visibility`).
- `docs/architecture/06-ai-contracts.md` §1 (chức năng 5 Option 1A và chức năng 6 chạy trên điện thoại, không gọi AI service), §3.3 (dùng chung ngưỡng qua `pose-rules.json`).
- `docs/features/fe-pose-logic.md` §2.4–§2.7 (hàm, FSM, `checkPose`, tempo); `docs/features/posture-correction.md` §5–§6 (ràng buộc request, mã lỗi); `docs/features/fe-workout.md` §2.2 "Đang tập", Q7.
- `docs/architecture/Claude_api_respone.md` §3, §5, §10 (mã ở bảng 2.4).
- `docs/architecture/04-auth-strategy.md` §2.2–§2.3 (`ai:use`), §7 ý 7 (ẩn/hiện theo permission).
- Code: `backend/app/schemas/pose_analysis.py`, `backend/app/schemas/workout.py` (`CreateExerciseSetRequest`, `RepEventInput`), `backend/app/api/v1/endpoints/pose_analyses.py`, `workout_sessions.py`; `frontend/src/utils/pose/*`, `src/screens/workout/WorkoutSessionScreen.tsx`, `useSessionView.ts`, `set-logic.ts`, `src/hooks/workout/useSetActions.ts` (mẫu chặn gửi lặp); test mẫu `__tests__/fe-workout-session-actions.test.tsx`, `fe-workout-services.test.ts`; fixture `test-utils/fe-workout-fixtures.tsx`, `fe-workout-plan-data.ts` (`SQUAT`, `BENCH`).
- Seed `database/postgresql/seeds/03_exercises.sql`: mã lỗi squat `SQUAT_BACK_ROUNDING` "Cong lưng dưới", `SQUAT_SHALLOW_DEPTH` "Xuống chưa đủ sâu".
- Mô tả dự án mục 5 (Option 1A) và mục 6.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test jest có ID ở đầu tên (`it('AITR-01 …')`) và mọi test đó pass. Toàn bộ test cũ (`fe-workout-*`, `fe-pose-*`…) vẫn pass.

Quy ước chung:
- File `__tests__/fe-ai-trainer-*.test.ts(x)`; fixture ở `test-utils/fe-ai-trainer-fixtures.ts(x)` (mới). Không gọi mạng.
- **Mock:**
  - `jest.mock('@/services/ai-trainer')`, `jest.mock('@/services/exercise-wiki')`, `jest.mock('@/services/workout')`, `jest.mock('@/services/auth')`;
  - `jest.mock('expo-router', …)` như `fe-workout-session-actions.test.tsx`;
  - `jest.mock('@/screens/ai-trainer/camera', () => ({ PoseCamera: jest.fn(() => null), useCameraAccess: jest.fn() }))`. Test lấy `onPose`, `onError`, `isActive`, `facing` từ props lần gọi cuối của `PoseCamera` mock rồi gọi trong `act`;
  - `jest.spyOn(Vibration, 'vibrate')`.
- Riêng test service thì `jest.spyOn(api, 'post' | 'get')` như `fe-workout-services.test.ts`.
- **Rule giả `TR`** (dữ liệu test, không phải ngưỡng thật):
  ```
  { source: 'test', view: 'side',
    rep: { joint: ['hip','knee','ankle'], start: 'extended', first_phase: 'eccentric',
           extended_deg: 160, flexed_deg: 100, partial_deg: 130, partial_mistake_code: 'SQUAT_SHALLOW_DEPTH' },
    checks: [{ mistake_code: 'SQUAT_BACK_ROUNDING', joint: ['shoulder','hip','knee'], min_deg: 40,
               max_deg: null, phases: ['eccentric','bottom','concentric'], severity: 'critical' }] }
  ```
  `TR0` là `TR` có `checks: []`. Test màn hình mock `getPoseRules` qua `jest.mock('@/utils/pose', () => ({ ...jest.requireActual('@/utils/pose'), getPoseRules: jest.fn(() => TR) }))`.
- **`sq(t, knee, hip)`** trả một `PoseFrame` với `width = height = 1000`, 33 landmark mặc định `{x:0,y:0,visibility:0.1}`. Riêng vai, hông, gối, cổ chân **trái** có `visibility 0.9` và vị trí dựng sao cho `measureJoint(px, ['hip','knee','ankle'], 0.5).angle_deg ≈ knee` và `measureJoint(px, ['shoulder','hip','knee'], 0.5).angle_deg ≈ hip`. Test tự kiểm điều này bằng `toBeCloseTo(…, 1)`. `NOBODY(t)` = `{ t_ms: t, landmarks: [], width: 1000, height: 1000 }`.
- **Chuỗi `SEQ`** (`(t, knee, hip)`):
  - F1 `(10000,170,170)`, F2 `(11000,150,170)`, F3 `(12000,95,170)`, F4 `(12500,95,170)`, F5 `(13000,140,170)`, F6 `(13500,165,170)`;
  - F7 `(14500,150,35)`, F8 `(15500,95,30)`, F9 `(16000,140,50)`, F10 `(16500,165,170)`;
  - F11 `(17000,150,170)`, F12 `(17500,125,170)`, F13 `(18500,165,170)`;
  - F14 `NOBODY(19000)`.
- **Fixture:**
  - `SQ_DETAIL` = `ExerciseDetail` của `barbell-back-squat` (`id 15`, `name 'Squat với tạ đòn'`, `supports_ai_tracking true`) với `mistakes`:
    - `{ id: 1, code: 'SQUAT_BACK_ROUNDING', title: 'Cong lưng dưới' }`;
    - `{ id: 2, code: 'SQUAT_KNEE_VALGUS', title: 'Gối chụm vào trong' }`;
    - `{ id: 4, code: 'SQUAT_SHALLOW_DEPTH', title: 'Xuống chưa đủ sâu' }`;
    - các field còn lại hợp lệ.
  - `ME_AI` có `ai:use`, `workout:manage_own`, `exercise:read`, `unit_system 'metric'`.
  - `WS` = buổi `ws-1` `in_progress` có `se-1` (`exercise` = `SQUAT` của `fe-workout-plan-data.ts`), 2 hiệp đã ghi: `set_no 1` (`weight_kg 55`) và `set_no 2` (`weight_kg 60`).
  - `useActiveWorkout` đặt `{ sessionId: 'ws-1', targets: { 'se-1': { target_sets 4, target_reps_min 6, target_reps_max 8, target_duration_seconds null, target_weight_kg 50, rest_seconds 120 } } }`.
  - `SAVED_SET` = `ExerciseSetDetail` `{ id: 101, set_no: 3, source: 'ai_realtime', … }`.
- **"Chạy tới tracking"**: `useCameraAccess` trả `granted`, bấm "Bắt đầu tập với AI", rồi gửi `sq(t,170,170)` với `t = 6000, 7000, 8000, 9000`. Khung 9000 làm `is_done`, nên được đưa vào session (rep chưa đổi). Sau đó gửi `SEQ` (bỏ F1).

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| AITR-01 | `nextAlignment` | Gọi nối tiếp, mỗi lần nhận kết quả lần trước: `(true,0)`, `(true,999)`, `(true,1000)`, `(true,2001)`, `(false,2500)`, `(true,2600)`, `(true,5599)`, `(true,5600)`. `ALIGN_COUNTDOWN_SECONDS` | `seconds_left` lần lượt `3`, `3`, `2`, `1`, `null`, `3`, `1`, `0`. `ready_since_ms` lần lượt `0`, `0`, `0`, `0`, `null`, `2600`, `2600`, `2600`. `is_done` chỉ `true` ở lần cuối. `ALIGN_COUNTDOWN_SECONDS === 3` |
| AITR-02 | `isBodyInFrame`, `skeletonSegments` | (a) `isBodyInFrame(TR, px(sq(0,170,170)), 0.5)`; vai trái `visibility 0.3`; `TR0` với vai trái 0.3; `[]`. (b) `skeletonSegments` trên `px(sq(0,95,30))` (bên phải 0.1), `violations = checkPose(TR, px, 'bottom')`, `{ minVisibility: 0.5, width: 1000, isMirrored: false }`. (c) như (b) với mọi landmark 0.9. (d) như (b) với `isMirrored: true` | (a) lần lượt `true`, `false`, `true` (TR0 không cần vai), `false`. (b) đúng 2 đoạn bên trái hiện: `left:shoulder-hip`, `left:hip-knee`, `left:knee-ankle` không có (thiếu cổ chân? xem fixture) **hoặc** đúng tập key các đoạn có cả hai đầu ≥ 0.5. Trong đó `left:shoulder-hip` và `left:hip-knee` có `is_violation true`, đoạn khác `false`, không có key `right:*`/`cross:*`. (c) đủ 12 key; chỉ `left:shoulder-hip`, `left:hip-knee` vi phạm; `cross:shoulder`, `cross:hip` có `is_violation false`. (d) `x1`, `x2` của mỗi đoạn bằng `1000 −` giá trị tương ứng ở (b) |
| AITR-03 | `createPoseSession({ rule: TR, minVisibility: 0.5 })` | Gửi `SEQ` F1–F14, rồi `finish(20000)` | Theo khung: F1 `at_start/top`; F2 `moving_out/eccentric`; F3, F4 `at_end/bottom`; F5 `moving_back/concentric`; F6 `completed_rep` = `{ rep_no 1, start_offset_ms 1000, eccentric_ms 1000, pause_bottom_ms 1000, concentric_ms 500, pause_top_ms 0, min 95, max 165, is_full_rom true }`, `rep_count 1`; `last_rep` sau F6 bằng rep đó. F7: `violations[0].mistake_code 'SQUAT_BACK_ROUNDING'`, `new_violation_codes ['SQUAT_BACK_ROUNDING']`. F8: vẫn vi phạm, `new_violation_codes []`. F10: rep 2 `{ start_offset_ms 4500, eccentric_ms 1000, pause_bottom_ms 500, concentric_ms 500 }`. F13: `partial_mistake_code 'SQUAT_SHALLOW_DEPTH'`, rep 3 `{ start_offset_ms 7000, eccentric_ms 500, pause_bottom_ms 0, concentric_ms 1000, min 125, max 165, is_full_rom false }`. F14: `is_body_visible false`, `rep_count 3`, `completed_rep null`. `finish`: `rep_count 3`; `rep_events[0].pause_top_ms 1000`, `[1].pause_top_ms 500`, `[2].pause_top_ms 0`; `tempo = { rep_count 3, avg_eccentric_ms 833, avg_pause_bottom_ms 500, avg_concentric_ms 667, avg_pause_top_ms 500, time_under_tension_ms 7500, full_rom_pct 66.7 }`; `evaluated_frames 13`, `violating_frames 2`, `correct_form_pct 84.62`; `issues` = `[{ 'SQUAT_BACK_ROUNDING', rep_no 2, offset_ms 4500, 'critical', ≈35 }, { 'SQUAT_SHALLOW_DEPTH', rep_no 3, offset_ms 8500, 'warning', 125 }]`; `stopped_at_ms 20000` |
| AITR-04 | `createPoseSession`: biên | (a) `NOBODY(9000)`, rồi F1–F6, rồi `sq(14500,150,35)`, rồi `finish(15000)`. (b) Chỉ `NOBODY(1000)`, `NOBODY(2000)`, rồi `finish(3000)`. (c) F1–F6, `sq(14500,150,35)`, `sq(15000,140,50)`, `sq(15500,95,30)`, rồi `finish`. (d) `TR0` với `SEQ` F1–F13, rồi `finish` | (a) `rep_count 1`; `rep_events[0].start_offset_ms 1000` (khung không người không đặt `t0`); `issues = [{ 'SQUAT_BACK_ROUNDING', rep_no null, offset_ms 4500 }]` (rep 2 chưa xong); `evaluated 7`, `violating 1`, `correct_form_pct 85.71`. (b) `rep_count 0`, `rep_events []`, `tempo null`, `evaluated_frames 0`, `correct_form_pct null`, `issues []`. (c) `new_violation_codes` khác rỗng ở 14500 và 15500, rỗng ở 15000; `issues` chỉ 1 phần tử `rep_no null`, `offset_ms 4500`. (d) `violating_frames 0`, `correct_form_pct 100`; `issues` chỉ có `SQUAT_SHALLOW_DEPTH` |
| AITR-05 | `buildAiSetRequest`, `buildPoseAnalysisRequest`, `aiWeightPrefill` | `R` = kết quả `finish` của AITR-03. (a) `buildAiSetRequest({ rep_events: R.rep_events, weight_kg: 60 })` và với `weight_kg: undefined`. (b) `buildPoseAnalysisRequest({ set_id: 101, result: R, mistakes: SQ_DETAIL.mistakes, analyzed_at: '2026-11-29T03:00:00.000Z' })`. (c) như (b) nhưng `mistakes` bỏ `SQUAT_SHALLOW_DEPTH`. (d) `R` có 501 issue mã `SQUAT_BACK_ROUNDING`, `offset_ms` 0…500. (e) `aiWeightPrefill(WS.se-1, target)`; `se` không có hiệp với `target_weight_kg 50`; `se` không có hiệp và `target null`; hiệp cuối `weight_kg null`, hiệp trước 55, `target 50` | (a) `toEqual({ set_type: 'working', source: 'ai_realtime', weight_kg: 60, rep_events: R.rep_events })`; bản không tạ không có key `weight_kg`; không bản nào có key `reps`. (b) `toEqual({ set_id: 101, model_name: 'mediapipe_blazepose', model_version: POSE_MODEL_VERSION, correct_form_pct: 84.62, detected_rep_count: 3, analyzed_at: '2026-11-29T03:00:00.000Z', issues: [{ mistake_id: 1, rep_no: 2, offset_ms: 4500, severity: 'critical', measured_angle_deg: ≈35 }, { mistake_id: 4, rep_no: 3, offset_ms: 8500, severity: 'warning', measured_angle_deg: 125 }] })`; `POSE_MODEL_VERSION` dài 1–50 ký tự. (c) `issues` chỉ còn `mistake_id 1`. (d) `issues.length === 500`, phần tử cuối `offset_ms 499`. (e) lần lượt `60`, `50`, `null`, `50` |
| AITR-06 | `formatTempoLine`, `formatFormPct`, `lastAnalysisLine` | `formatTempoLine({1000,500})`, `({833,667})`, `({3000,1000})`; `formatFormPct(84.62)`, `(100)`, `(null)`; `lastAnalysisLine` với `{ correct_form_pct 76, detected_rep_count 8, analyzed_at '2026-11-26T03:20:41Z' }`, với `detected_rep_count null`, `analyzed_at null`, `created_at '2026-11-25T03:00:00Z'`, và với `correct_form_pct null` | `"Xuống 1 s • Lên 0,5 s"`, `"Xuống 0,8 s • Lên 0,7 s"`, `"Xuống 3 s • Lên 1 s"`; `"84,6 %"`, `"100 %"`, `"—"`; `"Lần trước: 76 % đúng form • 8 rep • 26/11/2026"`, `"Lần trước: 76 % đúng form • 25/11/2026"`, chuỗi bắt đầu bằng `"Lần trước: — đúng form"` |
| AITR-07 | `src/services/ai-trainer.ts` | (a) `createAiSet('ws-1','se-1', body)`; `createPoseAnalysis(body)`; `listPoseAnalyses({ exercise_id: 15, mode: 'realtime_edge', limit: 1 })`, `api` trả `{ data: X }`. (b) `api.post` ném lỗi axios `422 validation_error`; `api.get` ném lỗi mạng (không có `response`) | (a) `api.post` gọi đúng một lần với `('/workout-sessions/ws-1/exercises/se-1/sets', body)`, rồi `('/ai/pose-analyses', body)`; `api.get` với `('/ai/pose-analyses', { params: { exercise_id: 15, mode: 'realtime_edge', limit: 1 } })`. Mỗi hàm trả đúng `X` (không `.data.data`). (b) promise reject; `getErrorCode(err)` lần lượt `'validation_error'` và `'network_error'` |
| AITR-08 | `src/app/ai-trainer/_layout.tsx` (chưa đăng nhập) | `useSession` có `status 'signedOut'`; rồi `status 'signedIn'` | `signedOut`: render `Redirect` với `href="/login"`, không render `Stack`. `signedIn`: render `Stack` `screenOptions.headerShown === false` |
| AITR-09 | Quyền (thiếu permission) | (a) `getMe` trả `ME_AI` bỏ `ai:use`, route `{ slug: 'barbell-back-squat' }`. (b) `ME_AI` bỏ `workout:manage_own`, chế độ hiệp `{ slug, session_id: 'ws-1', session_exercise_id: 'se-1' }`. (c) `getMe` treo; rồi `getMe` lỗi `500 internal_error` | (a) hiện "Bạn không có quyền dùng AI chỉnh tư thế"; `getExercise`, `listPoseAnalyses`, `getSession` đều có 0 lần gọi; không có button "Bắt đầu tập với AI". (b) hiện "Bạn không có quyền ghi buổi tập"; `getSession` 0 lần gọi. (c) `LoadingState`; rồi `ErrorState` có button "Thử lại", bấm thì `getMe` được gọi lại |
| AITR-10 | Intro: 4 trạng thái | `ME_AI`, chế độ tự do `barbell-back-squat`. (a) `getExercise` treo. (b) `getExercise` lỗi `500`, bấm "Thử lại". (c) lỗi `404 exercise_not_found`. (d) `SQ_DETAIL`, `listPoseAnalyses` trả 1 phần tử (`correct_form_pct 76`, `detected_rep_count 8`, `analyzed_at '2026-11-26T03:20:41Z'`). (e) `listPoseAnalyses` trả `data []`. (f) `listPoseAnalyses` lỗi. (g) `getPoseRules` trả `null` (slug `goblet-squat`, `supports_ai_tracking true`) | (a) có `LoadingState`. (b) có "Thử lại"; bấm thì `getExercise` gọi lần 2. (c) "Không tìm thấy bài tập" và button "Quay lại" (bấm gọi `router.back`). (d) hiện "Squat với tạ đòn", "Đặt điện thoại ngang người, lùi lại để thấy toàn thân", "Lần trước: 76 % đúng form • 8 rep • 26/11/2026", button "Bắt đầu tập với AI"; `getExercise` gọi với `'barbell-back-squat'`; `listPoseAnalyses` gọi với `{ exercise_id: 15, mode: 'realtime_edge', limit: 1 }`. (e) "Chưa có lần phân tích nào". (f) "Chưa tải được lần phân tích trước" và nút bắt đầu vẫn có. (g) "Bài này chưa hỗ trợ AI chỉnh tư thế", không có nút bắt đầu, `listPoseAnalyses` 0 lần gọi |
| AITR-11 | Intro chế độ hiệp | Params `{ slug: 'barbell-back-squat', session_id: 'ws-1', session_exercise_id: 'se-1' }`. (a) `getSession` trả `WS`. (b) `getSession` lỗi `404 workout_session_not_found`. (c) `session_exercise_id: 'se-x'`. (d) `WS` với `se-1.exercise` = `BENCH`. (e) `WS` với `status 'completed'` | (a) `getSession` gọi với `'ws-1'`; hiện "Hiệp 3" và nút "Bắt đầu tập với AI". (b) "Không tìm thấy buổi tập". (c) và (d) "Không tìm thấy bài trong buổi tập". (e) "Buổi tập đã kết thúc, không ghi thêm được". Ở (b)–(e) không có button "Bắt đầu tập với AI" |
| AITR-12 | Quyền camera và lỗi camera | Intro (d) của AITR-10, bấm "Bắt đầu tập với AI" với `useCameraAccess` lần lượt: (a) `{ status: 'checking' }`; (b) `{ status: 'denied', request, openSettings }`, bấm "Cấp quyền camera" rồi "Mở cài đặt"; (c) `granted`, rồi gọi `onError('x')` của `PoseCamera`, bấm "Thử lại" | (a) `LoadingState`, `PoseCamera` không được render. (b) hiện "Cần quyền camera để AI đếm rep và chỉnh tư thế"; `request` và `openSettings` mỗi hàm gọi 1 lần; `PoseCamera` không render. (c) `PoseCamera` render với `facing 'front'`, `isActive true`; sau `onError` hiện "Không mở được camera"; bấm "Thử lại" thì `PoseCamera` render lại |
| AITR-13 | Căn chỉnh và đếm ngược | Sau AITR-12 (c, trước `onError`): gửi `NOBODY(5000)`, rồi `sq(6000,170,170)`, `sq(7000,…)`, `sq(8000,…)`, `NOBODY(8500)`, `sq(9000,…)`, `sq(12000,…)` | Sau `NOBODY(5000)`: hiện "Lùi lại để toàn thân lọt vào khung hình", không có "Đã thấy toàn thân". Sau 6000: "Đã thấy toàn thân" và `CountdownRing` hiện "3". Sau 7000: "2"; sau 8000: "1". Sau `NOBODY(8500)`: quay về "Lùi lại…". Sau 9000: lại "3". Sau 12000: sang tracking, hiện số rep "0" và button "Dừng", không còn `CountdownRing` |
| AITR-14 | Tracking theo thời gian thực | "Chạy tới tracking" với `SQ_DETAIL` và rule `TR`; gửi F2–F13 | Sau F6: số rep "1"; hiện "Xuống 1 s • Lên 0,5 s"; `Vibration.vibrate` được gọi với `80`. Sau F7: hiện "Cong lưng dưới"; `vibrate` gọi với `300`. Sau F8: số lần gọi `vibrate(300)` không tăng. Sau F9: "Cong lưng dưới" không còn hiện. Sau F10: số rep "2". Sau F13: số rep "3", hiện "Xuống chưa đủ sâu", `vibrate(300)` tăng thêm 1. Tổng số lần gọi `vibrate(80)` là 3. `createAiSet`, `createPoseAnalysis` 0 lần gọi |
| AITR-15 | Dừng, tổng kết chế độ tự do, "Tập lại" | Như AITR-14 ở chế độ tự do, bấm "Dừng"; rồi bấm "Tập lại" → "Ở lại"; rồi "Tập lại" → "Bỏ kết quả" | Sau "Dừng": `PoseCamera` có `isActive false`. Hiện "3 rep", "84,6 % đúng form", "Đủ biên độ 66,7 %", "Tempo TB: Xuống 0,8 s • Lên 0,7 s", "Cong lưng dưới • 1 lần", "Xuống chưa đủ sâu • 1 lần", "Kết quả chưa được lưu. Mở AI từ một hiệp trong buổi tập để lưu vào sổ tập."; không có ô "Mức tạ", không có "Lưu hiệp"; `createAiSet` 0 lần gọi. "Tập lại" hiện "Bỏ kết quả hiệp này?"; "Ở lại" đóng khung, tổng kết vẫn hiện. "Bỏ kết quả" về căn chỉnh ("Lùi lại để toàn thân lọt vào khung hình" hoặc "Đã thấy toàn thân"), `PoseCamera` có `isActive true` |
| AITR-16 | Lưu hiệp thành công (chế độ hiệp) | Chế độ hiệp với `WS`, store như quy ước. "Chạy tới tracking", gửi F2–F13, bấm "Dừng". `createAiSet` trả `deferred` rồi resolve `SAVED_SET`; `createPoseAnalysis` trả `PoseAnalysis` hợp lệ. Bấm "Lưu hiệp" hai lần liên tiếp | Ô "Mức tạ" (`getByLabelText`) có giá trị `"60"`, suffix "kg". Trong lúc chờ: button "Lưu hiệp" có `accessibilityState.disabled true`; `createAiSet` gọi đúng 1 lần với `('ws-1', 'se-1', { set_type: 'working', source: 'ai_realtime', weight_kg: 60, rep_events: <3 rep như AITR-03> })`. Sau resolve: `createPoseAnalysis` gọi đúng 1 lần, **sau** `createAiSet`, body `set_id 101`, `model_name 'mediapipe_blazepose'`, `correct_form_pct 84.62`, `detected_rep_count 3`, `analyzed_at` khớp `/Z$/`, `issues` có `mistake_id` `[1, 4]`. `invalidateQueries` được gọi với `{ queryKey: ['workout-sessions','ws-1'] }` và `{ queryKey: ['ai','pose-analyses'] }`. `useActiveWorkout.getState().restEndsAt` ≈ `Date.now() + 120000`. Hiện "Đã lưu hiệp 3"; bấm "Về buổi tập" thì gọi `router.back` |
| AITR-17 | Ô mức tạ: sai, trống, imperial | Như AITR-16 tới tổng kết. (a) Nhập "abc", bấm "Lưu hiệp". (b) Xoá trống ô, bấm "Lưu hiệp". (c) `ME_AI` có `unit_system 'imperial'`, giữ giá trị điền sẵn, bấm "Lưu hiệp" | (a) hiện "Mức tạ phải từ 0 đến 1000 kg"; `createAiSet` 0 lần gọi. (b) `createAiSet` gọi với body không có key `weight_kg`. (c) ô hiện `formatNumber(kgToLb(60))`, suffix "lb"; body có `weight_kg` ≈ `60` (`toBeCloseTo(60, 1)`) |
| AITR-18 | Lỗi khi tạo hiệp | Như AITR-16 tới tổng kết; `createAiSet` lần lượt ném: (a) `409 session_not_in_progress`; (b) `404 session_exercise_not_found`; (c) `403 permission_denied`; (d) `422 validation_error` message "Dữ liệu gửi lên không hợp lệ"; (e) lỗi mạng. Sau (e), `createAiSet` resolve và bấm lại "Lưu hiệp" | Lần lượt hiện: "Buổi tập đã kết thúc, không ghi thêm được"; "Không tìm thấy bài trong buổi tập"; "Bạn không có quyền thực hiện thao tác này"; "Dữ liệu gửi lên không hợp lệ"; "Không kết nối được máy chủ". Trong mọi ca lỗi: `createPoseAnalysis` 0 lần gọi, `restEndsAt` vẫn `null`, tổng kết ("3 rep") vẫn hiện, "Lưu hiệp" bấm được lại. Lần thử lại thành công thì gọi `createPoseAnalysis` |
| AITR-19 | Lỗi khi lưu phân tích, thử lại không tạo trùng hiệp | Như AITR-16; `createAiSet` trả `SAVED_SET`; `createPoseAnalysis` lần 1 ném `404 exercise_set_not_found` (message "Không có hiệp"), lần 2 resolve. Bấm "Lưu hiệp", rồi "Thử lại" | Sau lần 1: hiện "Đã lưu hiệp nhưng chưa lưu được phân tích tư thế" và "Không có hiệp"; đã gọi `invalidateQueries` `['workout-sessions','ws-1']`; không còn button "Lưu hiệp". Bấm "Thử lại": `createPoseAnalysis` gọi lần 2 với cùng `set_id 101`; `createAiSet` tổng cộng vẫn **1** lần. Sau đó hiện "Đã lưu hiệp 3" |
| AITR-20 | Không đếm được rep | Chế độ hiệp, "Chạy tới tracking", chỉ gửi `NOBODY(10000)` và `sq(10500,150,170)` (chưa xong rep), bấm "Dừng" | Hiện "Chưa đếm được rep nào, hiệp không được lưu" và button "Tập lại"; không có ô "Mức tạ", không có "Lưu hiệp"; `createAiSet`, `createPoseAnalysis` 0 lần gọi |
| AITR-21 | `AiTrainerButton` trên màn đang tập | Render `WorkoutSessionScreen` (helper `renderSessionScreen` của `fe-workout`), `WS` có bài đang chọn `se-1` (`SQUAT`, còn hiệp chưa ghi), `ME` có `ai:use`. Bấm "AI đếm rep và chỉnh tư thế". Rồi lần lượt: bài đang chọn là `BENCH` (không có luật); `ME` bỏ `ai:use`; mọi hàng của `se-1` đã ghi | `getByRole('button', { name: 'AI đếm rep và chỉnh tư thế' })` có; bấm thì `router.push` gọi 1 lần với `'/ai-trainer/barbell-back-squat?session_id=ws-1&session_exercise_id=se-1'`. Ba ca sau: `queryByRole('button', { name: 'AI đếm rep và chỉnh tư thế' })` là `null`. Bảng hiệp ("Hiệp 1") vẫn hiện |
| AITR-22 | Trợ năng và rời màn | Ở tracking (sau AITR-13): (a) `getByLabelText('Quay lại')`, `getByLabelText('Đổi camera')`; bấm "Đổi camera". (b) Bấm "Quay lại" khi đang tracking → "Ở lại"; rồi "Quay lại" → "Bỏ kết quả". (c) Ở intro bấm "Quay lại". (d) Sau "Đã lưu hiệp 3" (AITR-16) bấm "Quay lại" | (a) hai nút icon tìm được bằng label; sau khi bấm "Đổi camera" thì `PoseCamera` có `facing 'back'`. Các nút có chữ ("Dừng", "Bắt đầu tập với AI", "Lưu hiệp", "Tập lại") tìm được bằng `getByRole('button', { name })`. (b) "Bỏ kết quả hiệp này?" hiện; "Ở lại" thì `router.back` 0 lần gọi; "Bỏ kết quả" thì `router.back` 1 lần. (c) `router.back` gọi ngay, không có khung xác nhận. (d) `router.back` gọi ngay, không hỏi |
| AITR-23 | `offset_ms` lẻ | `buildPoseAnalysisRequest` với lỗi `offset_ms` = `1234.6`, `0.4`, `-0.2` | `issues[].offset_ms` (đã sắp tăng dần) là `0`, `0`, `1235`: số nguyên, không âm |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Một route, hai chế độ.** Route `/ai-trainer/{slug}` là route mà `fe-exercise-wiki` đã điều hướng tới (`DetailContent.tsx`; `fe-exercise-wiki` §6 ý 7, Q2).
   - Chế độ hiệp thêm `session_id`, `session_exercise_id` trong query, đúng gợi ý "thêm nút điều hướng kèm `session_exercise_id`" của `fe-workout` Q7.
   - AI không có tab riêng (`frontend-standards.md` §8.3), module không sửa `(tabs)/_layout.tsx`.
2. **Thứ tự lưu: hiệp trước, phân tích sau.** `CreatePoseAnalysisRequest.set_id` bắt buộc và phải là hiệp của user (`posture-correction` §6 ý 4–5), nên phải tạo hiệp trước.
   - Hiệp gửi `source: 'ai_realtime'` với `rep_events` và bỏ `reps`, vì server tự điền `reps` = số rep (`CreateExerciseSetRequest`, `workout_sessions.py`). Không gửi `rep_events` rỗng: validator backend sẽ trả `422`, nên `rep_count = 0` thì không lưu (AITR-20).
   - Phân tích lỗi thì chỉ gửi lại phân tích, không tạo hiệp lần hai (AITR-19). Lý do: backend không chặn trùng và chưa có `Idempotency-Key` (`posture-correction` Q4).
3. **Quyền:**
   - Màn dùng `ai:use`, theo doc 04 §2.2–§2.3 (mọi tính năng AI dùng chung `ai:use`).
   - Chế độ hiệp cần thêm `workout:manage_own`; backend còn đòi `ai:use` cho hiệp có `source ≠ manual` (`workout_sessions.py`).
   - Ẩn/hiện chỉ theo `me.permissions` (doc 04 §7 ý 7).
   - "Không đăng nhập" ở frontend được kiểm bằng layout chuyển về `/login` (AITR-08). Riêng `401` và refresh token do `client.ts` của `fe-core` xử lý, module KHÔNG tự xử lý.
4. **Đọc dữ liệu module khác qua hook có sẵn:**
   - `useExerciseDetail` (`/exercises/{slug}`, thuộc `fe-exercise-wiki`): lấy `id`, `name`, `supports_ai_tracking`, `mistakes[].id/code/title` để đổi `mistake_code` sang `mistake_id` (`fe-pose-logic` §3, §6 ý 6);
   - `useWorkoutSession` (thuộc `fe-workout`): lấy `se`, số hiệp, mức tạ;
   - `useActiveWorkout`: mục tiêu, đồng hồ nghỉ.
   
   Service AI riêng ở `src/services/ai-trainer.ts`, kiểu riêng ở `src/types/ai-trainer.ts`. KHÔNG sửa `src/services/workout.ts`, `src/types/workout.ts`, vì `CreateSetRequest` của `fe-workout` cố ý chỉ nhận `manual`.
5. **Tách native khỏi logic.** Mọi import thư viện camera/MediaPipe nằm trong `src/screens/ai-trainer/camera/`. Test mock nguyên module này và gửi `PoseFrame` giả, nên jest không cần thiết bị, camera hay model.
   - Toàn bộ quy tắc (căn chỉnh, FSM, lỗi, khung xương, request) là hàm thuần có test.
   - Thời gian dùng `t_ms` của khung hình (Mô tả §6: "System Timestamp"), không dùng `Date.now()` trong logic đếm. Nhờ vậy test tất định.
6. **Đếm khung và % đúng form.** Khung được đánh giá = thấy khớp của rep và đã vào chu kỳ (`phase ≠ null`). Khung vi phạm = khung có ít nhất một `checkPose` vi phạm. % đúng form tính bằng `correctFormPct`, khớp `numeric(5,2)` (`fe-pose-logic` §2.7).
   - Rep thiếu biên độ không làm khung bị tính vi phạm; nó được ghi thành lỗi `partial_mistake_code` với `severity: 'warning'` (mặc định `IssueSeverity`).
   - Mỗi lỗi chỉ ghi một lần cho mỗi rep, để `issues` không phình theo số khung hình (giới hạn backend 500, AITR-05 d).
7. **Không gửi `overall_score`, `feedback_summary`, `frame_index`.** Mô tả §5 bước 5 chỉ yêu cầu "tỷ lệ % đúng form". Không có tài liệu nào định nghĩa công thức điểm kỹ thuật, nên không bịa (CLAUDE.md §1). `detected_rep_count` = `rep_count`. `model_name` = `'mediapipe_blazepose'`, theo ví dụ trong `pose_analysis.py`.
8. **Đếm ngược 3 giây và điều kiện "đủ điều kiện".** Ba giây theo Mô tả §5 bước 2 ("đếm ngược 3-2-1"). "Đủ điều kiện" = đo được góc của rep và của mọi luật kiểm tra. Mất người thì đếm lại từ đầu.
9. **Cảnh báo:** đoạn xương `flame` kèm chữ tên lỗi (màu không là tín hiệu duy nhất, §10.1) và rung bằng `Vibration` của `react-native` (không cần thư viện mới). Rep xong thì rung ngắn (Mô tả §6 bước 4 "bíp/rung"). Tiếng bíp: Q3.
10. **Mức tạ** không đo được bằng camera. Ô điền sẵn theo thứ tự: hiệp gần nhất của bài trong buổi, rồi mục tiêu giáo án, không có thì để trống (không bịa số, `AGENT_RESOURCES.md` §0, §3.1). Đọc giá trị bằng `parseSetInput` có sẵn để cùng quy tắc và thông điệp với hiệp nhập tay. Sau khi lưu, bật đồng hồ nghỉ như `useSetActions`.
11. **Camera trước, có lật gương.** Mô tả §6 bước 1 đặt điện thoại "hướng vào người" để người tập nhìn thấy màn hình. Có nút "Đổi camera". Camera trước thì khung xương lật theo trục x.
12. **Thư viện mới** (`allow_new_dependencies: yes`; Mô tả §5 "react-native-vision-camera kết hợp Frame Processors", "MediaPipe BlazePose"):
    - Chỉ được thêm `react-native-vision-camera`, runtime worklet mà frame processor của nó yêu cầu (vd `react-native-worklets-core`), và **một** binding MediaPipe Pose Landmarker chạy làm frame processor plugin. Binding phải trả đủ 33 landmark chuẩn hoá có `visibility` (`AGENT_RESOURCES.md` §4).
    - Agent chọn bản tương thích Expo SDK trong `package.json` (`expo ~58`), cài bằng `npx expo install` khi có thể. Ghi tên và phiên bản vào `REPORT.md`. KHÔNG thêm thư viện khác (âm thanh, keep-awake, axios-mock…).
    - Thêm plugin cấu hình của thư viện vào `frontend/app.json` (không phải file core), kèm chuỗi xin quyền camera tiếng Việt "Ứng dụng cần camera để AI đếm rep và chỉnh tư thế".
    - App phải chạy dev build, không dùng Expo Go (§1).
    - Không cài được bản tương thích thì dừng lại và báo; KHÔNG viết lại MediaPipe bằng tay.
13. **File model:** KHÔNG commit file trọng số `.task`/`.tflite`. Nếu binding cần file model đặt trong app thì ghi URL tải chính thức (trang MediaPipe Pose Landmarker) và đường dẫn đặt file vào `frontend/assets/models/README.md` (Q5).
14. **Không có mã lỗi mới.** Chỉ rẽ nhánh theo các mã ở bảng 2.4, đều đã có ở `Claude_api_respone.md` §10/§10.3. `network_error` là hằng phía client trong `errors.ts`.
15. **Giới hạn chạm file:**
    - Chỉ thêm file trong `src/screens/ai-trainer/`, `src/app/ai-trainer/`, `src/services/ai-trainer.ts`, `src/types/ai-trainer.ts`, `src/hooks/ai-trainer/`, `__tests__/fe-ai-trainer-*`, `test-utils/fe-ai-trainer-*`, `frontend/assets/models/README.md`;
    - sửa `frontend/app.json`, `package.json`, `package-lock.json`, và đúng 2 dòng của `WorkoutSessionScreen.tsx` (mục 2.1).
    
    Tuân `frontend-standards.md` §5: hàm ≤ 40 dòng logic, ≤ 4 tham số, file ≤ 300 dòng, không `any`, không `console.log`, không log landmark hay ảnh. Không dùng `TouchableOpacity`, `Image` của `react-native`, hay mã màu viết cứng.
16. **Coverage:** `PoseCamera.tsx` và `useCameraAccess.ts` bị mock trong test nên giữ thật mỏng (mục 2.3). Phần còn lại phải đủ coverage để tổng các file module thêm hoặc sửa đạt ≥ 70%.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Nút "Tập với AI" ở chi tiết bài tập (`fe-exercise-wiki`) đang chỉ xét `supports_ai_tracking`. Với các bài có cờ này nhưng chưa có luật (vd `dumbbell-row`, `goblet-squat`), nút vẫn hiện và màn AI báo "Bài này chưa hỗ trợ AI chỉnh tư thế". Có đổi điều kiện bên đó thành `canUseAiTrainer` (`frontend-standards.md` §8.3) không? Đổi thì phải sửa FEWIKI-14 của `fe-exercise-wiki`.
- **Q2.** Ở chế độ tự do (mở từ chi tiết bài tập), kết quả không được lưu vì `/ai/pose-analyses` cần `set_id`. Có muốn khi bấm lưu thì tự thêm bài vào buổi `in_progress` (hoặc tạo buổi mới) rồi ghi hiệp không? Cần chốt luồng và `added_via` (`wiki`). **Đã chốt 20/12/2026** ở `fe-ai-free-save.md`: lưu vào buổi `in_progress`, chưa có thì tạo buổi "Tập với AI"; `added_via = wiki`.
- **Q3.** Mô tả §5 bước 4 yêu cầu "tiếng bíp cảnh báo". Phát âm thanh cần thư viện (vd `expo-audio`) và một file âm thanh. Có cho thêm ở vòng sau không? Vòng này chỉ rung kèm chữ và màu.
- **Q4.** Trong lúc tập, màn hình có thể tự tắt. Có cho thêm `expo-keep-awake` không?
- **Q5.** File model Pose Landmarker (lite/full/heavy) đặt ở đâu và có commit vào repo không (dung lượng vài MB)? Owner chọn biến thể theo độ trễ đo trên máy thật.
- **Q6.** Owner thử trên điện thoại:
  - khung xương khớp người khi preview ở chế độ cover;
  - chiều xoay khung hình, lật gương ở camera trước;
  - độ trễ cảnh báo;
  - đếm rep với 6 bài có luật.

  Lệch thì chỉnh `PoseCamera` (toạ độ) hoặc `pose-rules.json` (ngưỡng, `fe-pose-logic` Q2).
- **Q7.** Có cần hiện lịch sử nhiều lần phân tích (danh sách `GET /ai/pose-analyses` phân trang) cho một bài không? Vòng này chỉ hiện lần gần nhất.
