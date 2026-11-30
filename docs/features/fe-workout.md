---
module: fe-workout
branch: feat/add-workout-tab-screens
commit_scope: fe-workout
owner: member3
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE Tập luyện – trang chủ, giáo án, xếp lịch, buổi đang tập, tổng kết, heatmap phục hồi

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module dựng tab **Tập luyện** của app React Native (Expo). Module phục vụ **chức năng số 2** của đề tài, "Workout Routine (Kiểm soát nhóm cơ để nghỉ)", và phần ghi buổi tập (set × rep × kg) mà chức năng 2 bước 2 cần. Các bước của kịch bản trong "Mô tả dự án" được làm như sau:

| Bước (Mô tả dự án, mục 2) | Màn hình / hành vi |
|---|---|
| Lập kế hoạch tập luyện | Trang chủ: "Giáo án của tôi", "Giáo án mẫu" (nhân bản bằng `POST /workout-plans`). Màn chi tiết giáo án |
| 1. Theo dõi trạng thái cơ thể: Heatmap đỏ (cần nghỉ) / xanh (sẵn sàng) | Trang chủ, mục "Trạng thái phục hồi": `MuscleHeatmap` (`react-native-body-highlighter`) và danh sách nhóm cơ chưa hồi phục |
| 2. Ghi nhận buổi tập, Volume = Set × Rep × Trọng lượng | Màn đang tập: bảng hiệp tách **mục tiêu / lần trước / hôm nay** (`AGENT_RESOURCES.md` §3.1), đồng hồ nghỉ lưu thời điểm kết thúc. Màn tổng kết hiện `total_volume_kg` do server tính |
| 3. AI dự đoán phục hồi, đếm ngược thời gian nghỉ của nhóm cơ | Màn tổng kết tự gọi `POST /workout-sessions/{id}/predict-recovery` một lần và hiện "hồi phục sau khoảng N giờ" cho từng nhóm cơ |
| 4. Cảnh báo khi xếp lịch lại nhóm cơ chưa hồi phục, đề xuất nhóm cơ đang sẵn sàng | Màn xếp lịch: khi server trả `422` có `details[].code = "muscle_not_recovered"`, màn hiện cảnh báo, danh sách nhóm cơ đang sẵn sàng và nút "Vẫn xếp lịch" (`acknowledge_recovery_warning: true`) |
| 5. Báo cáo phục hồi dài hạn | Ngoài phạm vi (mục 3) |

Hiện trạng code (đã kiểm tra; đã merge `fe-core`, `fe-auth`; backend `workout-routine`, `exercise-wiki`, `be-media-delivery` và `/workout-sessions` đã có endpoint):
- `src/screens/home/HomeScreen.tsx` mới là màn **giữ chỗ**. Route `src/app/(tabs)/index.tsx` (`/`) đã có. File này export `HealthCard`, và `__tests__/home-screen.test.tsx` đang import `HealthCard`. **Giữ nguyên export `HealthCard`** (không render nó trên trang chủ mới).
- Đã có sẵn và dùng lại (KHÔNG viết lại):
  - core, chỉ dùng, KHÔNG sửa: `src/services/api/client.ts` (`api`), `src/services/api/errors.ts` (`getErrorCode`, `getFieldErrors`, `getErrorMessage`, `NETWORK_ERROR`), `src/styles/theme.ts` (`useTheme`, `spacing`, `radius`, `sizes`, `typography`);
  - hook và kiểu: `src/hooks/auth/useMe.ts` (`useMe`), `src/types/page.ts` (`Page<T>`), `src/types/auth.ts` (`Me`, `UnitSystem`);
  - tiện ích: `src/utils/format.ts` (`formatNumber`, `formatDate`, `parseDateVi`, `parseDecimalVi`), `src/utils/units.ts` (`kgToLb`, `lbToKg`, `formatWeight`), `src/screens/profile/screen-error.ts` (`screenErrorMessage`);
  - component chung `src/components/common/`: `Screen`, `ScreenHeader`, `SectionHeader`, `Chip`, `HeroCard`, `ListItem`, `MediaThumb`, `WeekStrip` (`buildWeek`, `startOfWeek`), `DetailSheet`, `GradientButton`, `CountdownRing`, `FullscreenTimer` (`formatClock`), `TextField`, `AppText`, `LoadingState`, `ErrorState`, `EmptyState`.
- **Chưa có:** `MuscleHeatmap` (module này dựng, `frontend-standards.md` §8.2). `react-native-body-highlighter@^3.2.0` và `react-native-svg` đã có trong `package.json`.
- Backend **không có** `GET /workout-plans/{id}`, không có danh sách buổi/bài của giáo án mẫu, và `POST /workout-sessions` không nhận `scheduled_workout_id` (mục 6, Q1–Q3).

## 2. Phạm vi

### 2.1. Màn hình (theo `frontend-standards.md` §8.3, dòng "Tập luyện")

| Màn hình (file trong `src/screens/`) | Route (`src/app/`) | Ảnh mẫu (`docs/ui-refs/home-workout/`) | Endpoint backend (qua `api`, base `/api/v1`) và quyền |
|---|---|---|---|
| Trang chủ `home/HomeScreen.tsx` (thay màn giữ chỗ, tách component con trong `home/`) | `(tabs)/index.tsx` → `/` (đã có) | `01-home-top.jpg`, `03-home-custom-recommended.jpg`, `04-home-stretch-goals.jpg`, `07-challenges.jpg` | `GET /auth/me` (qua `useMe`). `GET /scheduled-workouts`, `GET /workout-plans`, `POST /workout-plans`, `GET /recovery/muscle-groups`, `GET /workout-sessions` (`workout:manage_own`). `GET /plan-templates` (`plan_template:read`) |
| Chi tiết giáo án `workout/PlanDetailScreen.tsx` | `workout/plans/[id].tsx` → `/workout/plans/{id}` (query `day` tuỳ chọn) | `08-plan-detail.jpg` | `GET /workout-plans` (`workout:manage_own`); `GET /exercises/{id}/alternatives` (`exercise:read`); `POST /workout-sessions`, `POST /workout-sessions/{id}/exercises` (`workout:manage_own`) |
| Xếp lịch `workout/ScheduleWorkoutScreen.tsx` | `workout/schedule.tsx` → `/workout/schedule` (params `plan_day_id`, `day_name`) | nút theo `08-plan-detail.jpg` | `POST /scheduled-workouts`, `GET /recovery/muscle-groups?recovery_status=ready` (`workout:manage_own`) |
| Đang tập `workout/WorkoutSessionScreen.tsx` (sẵn sàng, bảng hiệp, nghỉ; tách component con) | `workout/session/[id].tsx` → `/workout/session/{id}` | `09-workout-ready.jpg`, `10-workout-rest.jpg` | `GET /workout-sessions/{id}`, `GET /workout-sessions?status=completed`, `POST …/exercises/{se}/sets`, `DELETE …/sets/{set_id}`, `POST /workout-sessions/{id}/finish` (`workout:manage_own`) |
| Tổng kết `workout/WorkoutSummaryScreen.tsx` | `workout/summary/[id].tsx` → `/workout/summary/{id}` | thẻ theo `11-report-history-weight.jpg` | `GET /workout-sessions/{id}`, `POST /workout-sessions/{id}/predict-recovery` (`workout:manage_own`) |

- Route trong `src/app/` chỉ là file mỏng `export { default } from '@/screens/...'` (`frontend-standards.md` §2).
- Thêm `src/app/workout/_layout.tsx` giống hệt `src/app/account/_layout.tsx`: Stack `headerShown: false`, chuyển về `/login` khi `AUTH_REQUIRED && status === 'signedOut'`.
- Màn phụ (chi tiết giáo án, xếp lịch) có nút quay lại `accessibilityLabel="Quay lại"` gọi `router.back()`. `DetailSheet` đã có sẵn nút này.

### 2.2. Luồng bắt buộc

**Quyền** (doc 04 §7 ý 7): chỉ dựa vào `me.permissions` của `useMe()`.
- `useMe` đang tải thì hiện `LoadingState`. `useMe` lỗi thì hiện `ErrorState` với `getErrorMessage(err)` và nút "Thử lại" (refetch).
- Thiếu `workout:manage_own`: trang chủ chỉ hiện `ScreenHeader` và `EmptyState` "Bạn không có quyền dùng tính năng tập luyện". KHÔNG gọi API nào của `src/services/workout.ts`.
- Thiếu `plan_template:read`: không hiện mục "Giáo án mẫu" và không gọi `listPlanTemplates`.
- Thiếu `exercise:read`: không hiện nút "Đổi bài …" ở chi tiết giáo án.

**Ngày giờ**: "hôm nay" và tuần (Thứ Hai → Chủ nhật) tính theo giờ máy qua `todayKey`, `weekRange`. KHÔNG dùng `toISOString()` để lấy ngày.

**Trang chủ** (`ScreenHeader` "Tập luyện", không truyền `streakDays`). Các mục theo thứ tự:
1. **Buổi dở** (`useInProgressSession` = `listSessions({ status: 'in_progress', limit: 1 })`).
   - Có phần tử: thẻ "Buổi tập đang dở" hiện `name` và nút "Tiếp tục" → `router.push('/workout/session/' + id)`.
   - Không có phần tử: không hiện gì.
2. **"Mục tiêu tuần"** (`listSchedules({ from, to, limit: 100 })`, với `{from, to} = weekRange(new Date())`).
   - `WeekStrip` dùng `buildWeek(new Date(), doneDates)`, `doneDates` = `scheduled_date` của các lịch `is_completed = true`.
   - Dòng "Đã tập {số lịch is_completed}/{số lịch status = planned} buổi theo lịch".
3. **"Hôm nay"**: các lịch có `scheduled_date === todayKey(new Date())` và `status = 'planned'`. Mỗi thẻ gồm:
   - tiêu đề = `title ?? plan_day.name`;
   - dòng phụ = `plan_day.plan_name`, hoặc "Buổi tự do" khi `plan_day = null`;
   - "Đã hoàn thành" khi `is_completed`;
   - "Đã xác nhận tập dù nhóm cơ chưa hồi phục" (màu `flame`) khi `recovery_warning_ack_at` khác null;
   - nút "Xem buổi tập" **chỉ khi** `plan_day.plan_id` có trong danh sách giáo án của tôi. Bấm → `router.push('/workout/plans/' + plan_id + '?day=' + plan_day.id)`.
   - Không có lịch: "Hôm nay chưa có lịch tập".
4. **"Giáo án của tôi"** (`listWorkoutPlans({ limit: 100 })`). Bỏ giáo án `archived`.
   - Mỗi giáo án là một `ListItem`: tiêu đề `name`, `meta` = "{days.length} buổi • {duration_weeks} tuần" (bỏ vế tuần khi null), `badge` "Nháp" khi `draft`. Bấm → `router.push('/workout/plans/' + id)`.
   - Rỗng: `EmptyState` "Bạn chưa có giáo án" kèm "Chọn một giáo án mẫu bên dưới để bắt đầu".
5. **"Giáo án mẫu"** (`listPlanTemplates({ limit: 20 })`): băng chuyền ngang các `HeroCard`.
   - Nội dung thẻ: `tag` = `difficulty?.name`; `title` = `name`; `stats` = `[{ icon 'calendar', value '{duration_weeks} tuần', label 'Thời lượng' }, { icon 'barbell', value '{day_count} buổi', label 'Mỗi chu kỳ' }]`; `ctaLabel` "Dùng giáo án".
   - Bấm "Dùng giáo án" → `createWorkoutPlan({ source_plan_id: id })`. Trong lúc chờ không gửi lần hai.
   - Thành công: `invalidateQueries({ queryKey: ['workout-plans'] })` rồi `router.push('/workout/plans/' + plan.id)`.
   - Lỗi: hiện thông điệp ngay trong mục theo bảng 2.4.
   - Rỗng: "Chưa có giáo án mẫu".
6. **"Trạng thái phục hồi"** (`listMuscleRecovery({ limit: 100 })`).
   - `MuscleHeatmap` và chú giải 3 màu.
   - Danh sách nhóm cơ có `recovery_status ≠ ready`, sắp `recovery_pct` tăng dần. Mỗi dòng gồm `muscle_name` và "{RECOVERY_LABELS[status]} • còn {formatNumber(remaining_hours, 0)} giờ".
   - Mọi nhóm đều `ready`: "Mọi nhóm cơ đã sẵn sàng tập". `data = []`: "Chưa có dữ liệu phục hồi".

Mỗi mục có trạng thái tải và lỗi **riêng**: `LoadingState`, hoặc `ErrorState` với `screenErrorMessage(err)` và "Thử lại". Các mục khác vẫn hiện. Trang chủ có thể dùng `Screen` `onRefresh` để refetch.

**Chi tiết giáo án** (`id`, `day` lấy từ `useLocalSearchParams`).
- Dữ liệu: `useWorkoutPlans()`, rồi tìm giáo án theo `id`.
  - Đang tải: `LoadingState`. Lỗi: `ErrorState` kèm "Thử lại".
  - Không tìm thấy: `EmptyState` "Không tìm thấy giáo án" và nút "Quay lại".
- `DetailSheet`: `media` = `MediaThumb` không có `uri` (khối dự phòng, Q6), `onBack` = `router.back`.
- Hiện `name`, `description`, và dòng "{days.length} buổi • {duration_weeks} tuần".
- Chip "Buổi {day_no}" cho từng buổi. Buổi được chọn = buổi có `id === day`, không có thì lấy buổi đầu. Dưới chip là tên buổi.
- Mỗi bài là một `ListItem`:
  - tiêu đề = tên bài (bài thay nếu đã đổi);
  - `meta` = `formatPlanExerciseMeta(ex, unit)`. Đã đổi bài thì thêm tiền tố "Thay cho {tên bài gốc} • ";
  - `badge` "AI" khi `exercise.supports_ai_tracking` (bài đã đổi thì không có badge).
- Nút "Đổi bài {tên bài gốc}" (khi có `exercise:read`) mở khung bài thay thế ngay dưới bài, gọi `listExerciseAlternatives(exercise.id, { limit: 5 })`.
  - Mỗi gợi ý là nút có nhãn `name`. Bấm thì đổi bài **cho buổi tập sắp bắt đầu** (state cục bộ, không sửa giáo án) và đóng khung.
  - Khung có nút "Đóng"; trạng thái tải, lỗi (thông điệp kèm "Thử lại"); rỗng: "Không có bài thay thế".
- `GradientButton` "Bắt đầu" chạy `startPlanDay` (bên dưới). Nút ở trạng thái `loading` trong lúc chạy.
- Nút "Xếp lịch" → `router.push({ pathname: '/workout/schedule', params: { plan_day_id: day.id, day_name: day.name } })`.

**`startPlanDay`** (`src/screens/workout/start-plan-day.ts`, gọi từ hook mutation):
1. `startSession({ name: day.name })`.
2. Với từng bài theo `order_no`, gọi **tuần tự** (chờ lần trước xong): `addSessionExercise(session.id, { exercise_id, added_via: 'manual' })`. Bài đã đổi thì gửi `exercise_id` của bài thay và thêm `notes: 'Thay cho {tên bài gốc}'`.
3. `useActiveWorkout.getState().begin({ sessionId, planId, planDayId, targets, now: Date.now() })`.
   - `targets` gồm, cho từng bài: key = `id` của `SessionExercise` trả về, value = `PlanExerciseTarget` của bài gốc.
   - `readyEndsAt = now + READY_SECONDS × 1000`.
4. `invalidateQueries({ queryKey: ['workout-sessions'] })`, rồi `router.replace('/workout/session/' + session.id)`.

Lỗi ở bước 1–2 thì dừng, không gọi `begin`, không điều hướng, và hiện thông điệp theo bảng 2.4.
- Riêng `session_already_in_progress`: hiện thêm nút "Tiếp tục buổi dở" → `router.push('/workout/session/' + <id của useInProgressSession>)`.
- Lỗi ở bước 2: vẫn `invalidateQueries({ queryKey: ['workout-sessions'] })`, để trang chủ hiện thẻ buổi dở.

**Xếp lịch**:
- Hiện tiêu đề "Xếp lịch tập" và `day_name`.
- Ô "Ngày tập (dd/mm/yyyy)" điền sẵn `formatDate(todayKey(new Date()))`. Nút "Xếp lịch".
- `parseDateVi` trả `null` thì hiện "Ngày tập phải có dạng dd/mm/yyyy" dưới ô và không gọi API.
- Gửi `createSchedule({ scheduled_date, plan_day_id })`, KHÔNG có key `acknowledge_recovery_warning`. Trong lúc chờ không gửi lần hai.
- Thành công: `invalidateQueries({ queryKey: ['scheduled-workouts'] })` rồi `router.back()`.
- **Cảnh báo phục hồi**: lỗi có `getErrorCode = 'validation_error'` và ít nhất một `details[].code === 'muscle_not_recovered'`. Khi đó hiện khung gồm:
  - tiêu đề "Nhóm cơ chưa hồi phục";
  - từng `details[].message`;
  - dòng "Nhóm cơ đang sẵn sàng: {muscle_name nối bằng ', '}" từ `useReadyMuscles` (`listMuscleRecovery({ recovery_status: 'ready', limit: 100 })`, chỉ bật khi khung đang hiện);
  - nút "Vẫn xếp lịch": gửi lại cùng ngày với `acknowledge_recovery_warning: true`;
  - nút "Chọn ngày khác": ẩn khung.
- Lỗi khác theo bảng 2.4.

**Đang tập** (`id` từ params):
- Dữ liệu: `useWorkoutSession(id)`.
  - Đang tải: `LoadingState`. Lỗi: `ErrorState` kèm "Thử lại".
  - `workout_session_not_found`: "Không tìm thấy buổi tập" và nút "Về trang chủ" → `router.replace('/')`.
  - `status ≠ in_progress`: `router.replace('/workout/summary/' + id)`.
- Đầu màn hiện `name`, "Bài {i}/{n}", và `Chip` cho từng bài (nhãn `exercise.name`). Chip đang chọn có `selected`.
  - Bài mặc định là bài đầu tiên còn hiệp chưa ghi (`nextPending(rows, 0)`). Không còn hiệp nào thì lấy bài đầu.
- **Mục tiêu** của một bài = `targets[session_exercise.id]` của `useActiveWorkout`, chỉ khi `useActiveWorkout.sessionId === id`. Ngược lại là `null`.
- **Lần trước** (`usePreviousSessions`): `listSessions({ status: 'completed', limit: PREVIOUS_LOOKBACK })`, rồi `getSession` cho từng phần tử (`useQueries`, key `['workout-sessions', id]`). Kết quả qua `findPreviousSets(sessions, exercise.id, id)`.
  - Lỗi hoặc chưa tải xong thì cột hiện "—", không hiện thông điệp lỗi.
- **Sẵn sàng** (ảnh 09): khi `useActiveWorkout.sessionId === id` và `readyEndsAt` khác null.
  - Hiện "ĐÃ SẴN SÀNG TẬP!", tên bài đang chọn, `CountdownRing` với `remaining = secondsLeft(readyEndsAt, Date.now())` và `total = READY_SECONDS`, nút "Bắt đầu ngay".
  - Bấm nút, hoặc `remaining` về 0, thì gọi `clearReady()`.
  - Đồng hồ cập nhật bằng `setInterval` 1000 ms, nhưng giá trị luôn tính lại từ thời điểm kết thúc đã lưu.
- **Bảng hiệp** của bài đang chọn: `rows = buildSetRows({ targetSets: target?.target_sets ?? null, logged: se.sets, previous, extraRows })`.
  - Hàng tiêu đề: "Hiệp", "Mục tiêu", "Lần trước", "Hôm nay".
  - Mỗi hàng là `View` có `accessibilityLabel="Hiệp {set_no}"`, gồm:
    - cột mục tiêu: `formatTargetSet(target, unit)`;
    - cột lần trước: `formatSetValue(row.previous, unit)`;
    - cột hôm nay: `formatSetValue(row.logged, unit)` kèm nút "Xoá hiệp {set_no}" khi đã ghi.
  - **Chỉ hàng chưa ghi đầu tiên** có ô nhập, điền sẵn theo `prefillFor(row, target)` (giá trị điền sẵn **chưa** tính là đã làm, `AGENT_RESOURCES.md` §3.1):
    - bài theo thời gian (`isDurationTarget(target)`): ô "Số giây";
    - còn lại: ô "Số rep" và ô "Mức tạ" có `suffix` "kg"/"lb" theo `unit_system`. Imperial thì giá trị điền sẵn là `formatNumber(kgToLb(kg))`.
  - Nút "Xác nhận hiệp {set_no}" và dòng "Đã ghi {số hàng đã ghi}/{số hàng} hiệp".
  - Nút "Thêm hiệp" tăng `extraRows` thêm 1 (state cục bộ theo bài).
- **Xác nhận hiệp**:
  - `parseSetInput(...)` lỗi thì hiện lỗi dưới khối nhập và không gọi API.
  - Hợp lệ thì gọi `createSet(id, se.id, body)`. Trong lúc chờ không gửi lần hai.
  - Thành công: `invalidateQueries({ queryKey: ['workout-sessions', id] })`. Nếu `target?.rest_seconds` > 0 thì `startRest(target.rest_seconds, Date.now())`. Không có mục tiêu nghỉ thì không bật đồng hồ (Q5).
- **Nghỉ** (ảnh 10): khi `restEndsAt` khác null và `sessionId === id`, hiện `FullscreenTimer` thay cho bảng:
  - `title` "NGHỈ", `secondsLeft = secondsLeft(restEndsAt, Date.now())`;
  - `nextLabel` = "TIẾP THEO {exerciseIndex+1}/{n}: {tên bài} – hiệp {set_no}" theo `nextPending(rows, chỉ số bài hiện tại)`, hoặc "TIẾP THEO: Kết thúc buổi tập" khi `null`;
  - "+20s" gọi `addRest(20)`, "Bỏ qua" gọi `clearRest()`. Về 0 thì tự `clearRest()`;
  - khi nghỉ xong, bài đang chọn chuyển sang bài của `nextPending`.
  
  Thời điểm kết thúc nằm trong store zustand, nên rời màn rồi quay lại vẫn đúng giờ (`AGENT_RESOURCES.md` §3.1).
- **Xoá hiệp**: `deleteSet(id, se.id, set.id)`, rồi invalidate `['workout-sessions', id]`. KHÔNG đổi `restEndsAt`, `readyEndsAt`, `targets`.
- **Kết thúc**: nút "Kết thúc buổi tập". `pending = countPendingSets(rows của mọi bài)`, `logged` = tổng số hiệp đã ghi.
  - `logged = 0`: khung xác nhận "Bạn chưa ghi hiệp nào. Huỷ buổi tập này?", nút "Huỷ buổi tập" và "Tập tiếp". Bấm "Huỷ buổi tập" → `finishSession(id, { status: 'abandoned' })` → `reset()` → `router.replace('/')`.
  - `pending > 0`: khung "Còn {pending} hiệp chưa ghi. Kết thúc và lưu phần đã tập?", nút "Kết thúc" và "Tập tiếp".
  - `pending = 0`: kết thúc ngay, không hỏi.
  - Kết thúc: `finishSession(id, { status: 'completed' })` → `reset()` → invalidate `['workout-sessions']` và `['scheduled-workouts']` → `router.replace('/workout/summary/' + id)`.
  - Lỗi `session_not_in_progress`: invalidate `['workout-sessions', id]` (màn tự chuyển sang tổng kết). Lỗi khác hiện thông điệp, không điều hướng.

**Tổng kết** (`id` từ params; `useWorkoutSession(id)`):
- Trạng thái tải, lỗi và 404 giống màn đang tập. `status = in_progress` thì `router.replace('/workout/session/' + id)`.
- Hiện "Hoàn thành!", `name`, "{formatNumber(duration_minutes ?? 0, 0)} phút", `formatWeight(total_volume_kg, unit)`, "{completed_set_count} hiệp", "{total_reps} rep". KHÔNG hiện `est_calories_kcal`.
- `status = completed`: gọi `predictRecovery(id)` **đúng một lần** khi vào màn (dùng `useRef` để chặn gọi lại).
  - Thành công: `invalidateQueries({ queryKey: ['recovery'] })`, hiện tiêu đề "Phục hồi cơ". Mỗi dự đoán một dòng "{muscle_name}: hồi phục sau khoảng {hoursUntil(recovered_at, new Date())} giờ", hoặc "{muscle_name}: đã hồi phục" khi kết quả là 0.
  - `predictions = []`: "Buổi tập chưa có hiệp tính tải phục hồi".
  - Lỗi (mọi mã): "Chưa cập nhật được trạng thái phục hồi" kèm nút "Thử lại" (gọi lại `predictRecovery`).
- `status = abandoned`: hiện "Buổi tập đã huỷ", không gọi `predictRecovery`.
- Nút "Về trang chủ" → `router.replace('/')`.

### 2.3. Service, kiểu, store, hook, hàm thuần (tên cố định để test mock thống nhất)

| Hàm | File | Gọi | Trả về |
|---|---|---|---|
| `listPlanTemplates(params)` | `src/services/workout.ts` | `api.get('/plan-templates', { params })` | `Page<PlanTemplate>` |
| `listWorkoutPlans(params)` | ″ | `api.get('/workout-plans', { params })` | `Page<WorkoutPlan>` |
| `createWorkoutPlan(body)` | ″ | `api.post('/workout-plans', body)` | `WorkoutPlan` |
| `listSchedules(params)` | ″ | `api.get('/scheduled-workouts', { params })` (`from`, `to`, `status`, `limit`, `cursor`) | `Page<ScheduledWorkout>` |
| `createSchedule(body)` | ″ | `api.post('/scheduled-workouts', body)` | `ScheduledWorkout` |
| `listMuscleRecovery(params)` | ″ | `api.get('/recovery/muscle-groups', { params })` | `Page<MuscleRecoveryStatus>` |
| `listSessions(params)` | ″ | `api.get('/workout-sessions', { params })` | `Page<WorkoutSessionSummary>` |
| `getSession(id)` | ″ | `api.get('/workout-sessions/' + id)` | `WorkoutSession` |
| `startSession(body)` | ″ | `api.post('/workout-sessions', body)` | `WorkoutSession` |
| `addSessionExercise(sessionId, body)` | ″ | `api.post('/workout-sessions/' + sessionId + '/exercises', body)` | `SessionExercise` |
| `createSet(sessionId, sessionExerciseId, body)` | ″ | `api.post('/workout-sessions/{sessionId}/exercises/{sessionExerciseId}/sets', body)` | `ExerciseSetDetail` |
| `deleteSet(sessionId, sessionExerciseId, setId)` | ″ | `api.delete('/workout-sessions/{sessionId}/exercises/{sessionExerciseId}/sets/{setId}')` | `void` |
| `finishSession(id, body)` | ″ | `api.post('/workout-sessions/' + id + '/finish', body)` | `WorkoutSession` |
| `predictRecovery(id)` | ″ | `api.post('/workout-sessions/' + id + '/predict-recovery')` (không có body) | `PredictRecoveryResponse` |
| `listExerciseAlternatives(exerciseId, params)` | ″ | `api.get('/exercises/' + exerciseId + '/alternatives', { params })` | `Page<ExerciseAlternative>` |

Mọi hàm trả `res.data`, không đọc `.data.data` (`Claude_api_respone.md` §1, §5). `deleteSet` trả `undefined`.

**Kiểu** (`src/types/workout.ts`). Giữ snake_case, khớp `backend/app/schemas/workout.py`, `workout_routine.py`, `schedule.py`, `recovery.py`, `catalog.py`. UUID là `string`; ID danh mục (`exercise.id`, `muscle_group_id`, `goal_type_id`, `difficulty_level_id`, `difficulty.id`) và `ExerciseSet.id` là `number`; ngày là `yyyy-mm-dd`; thời điểm là ISO.
- `ExerciseRef`: `id`, `slug`, `name`, `supports_ai_tracking`.
- `PlanExercise`: `id`, `order_no`, `exercise`, `target_sets`, `target_reps_min`, `target_reps_max`, `target_duration_seconds`, `target_weight_kg`, `target_rpe`, `rest_seconds`, 4 cột `tempo_*_s`, `notes`.
- `PlanExerciseTarget` = `Pick<PlanExercise, 'target_sets' | 'target_reps_min' | 'target_reps_max' | 'target_duration_seconds' | 'target_weight_kg' | 'rest_seconds'>`.
- `PlanDay`: `id`, `day_no`, `name`, `notes`, `exercises`.
- `PlanStatus` = `'draft' | 'active' | 'archived'`.
- `WorkoutPlan`: `id`, `name`, `description`, `source_plan_id`, `goal_type_id`, `difficulty_level_id`, `duration_weeks`, `status`, `days`, `created_at`, `updated_at`.
- `CreateWorkoutPlanRequest`: `{ source_plan_id: string; name?: string; status?: 'draft' | 'active' }`.
- `Difficulty`: `id`, `code`, `name`, `rank`.
- `PlanTemplate`: `id`, `name`, `description`, `goal_type_id`, `difficulty` (`Difficulty | null`), `duration_weeks`, `day_count`, `created_at`.
- `ScheduleStatus` = `'planned' | 'skipped' | 'cancelled'`.
- `ScheduledPlanDay`: `id`, `plan_id`, `plan_name`, `day_no`, `name`.
- `ScheduledWorkout`: `id`, `scheduled_date`, `title`, `notes`, `status`, `plan_day` (`ScheduledPlanDay | null`), `recovery_warning_ack_at`, `workout_session_id`, `is_completed`, `created_at`.
- `CreateScheduleRequest`: `scheduled_date`, `plan_day_id?`, `title?`, `notes?`, `acknowledge_recovery_warning?`.
- `ListSchedulesParams`: `from?`, `to?`, `status?`, `limit?`, `cursor?`.
- `RecoveryStatus` = `'fatigued' | 'recovering' | 'ready'`.
- `MuscleRecoveryStatus`: `muscle_group_id`, `muscle_code`, `muscle_name`, `heatmap_region_key`, `recovery_status`, `recovery_pct`, `remaining_hours`, `fatigue_score`, `last_trained_at`, `recovered_at`, `last_session_id`, `model_version`.
- `RecoveryPrediction`: `session_id`, `session_name`, `trained_at`, `muscle_group_id`, `muscle_code`, `muscle_name`, `model_version`, `fatigue_score`, `recovered_at`, `predicted_at`.
- `PredictRecoveryResponse`: `session_id`, `model_version` (`string | null`), `predictions`.
- `SessionStatus` = `'in_progress' | 'completed' | 'abandoned'`. `SetType` = `'warmup' | 'working' | 'drop' | 'failure'`. `LogSource` = `'manual' | 'ai_realtime' | 'ai_video'`.
- `ExerciseSet`: `id`, `set_no`, `set_type`, `reps`, `weight_kg`, `duration_seconds`, `distance_m`, `rpe`, `rest_seconds`, `source`, `completed_at`, `volume_kg`, `est_1rm_kg`, `tempo` (`unknown | null`). `ExerciseSetDetail` = `ExerciseSet` + `rep_events: unknown[]`.
- `SessionExercise`: `id`, `exercise`, `order_no`, `added_via`, `notes`, `sets`.
- `WorkoutSessionSummary`: `id`, `name`, `status`, `started_at`, `ended_at`, `duration_minutes`, `exercise_count`, `completed_set_count`, `total_reps`, `total_volume_kg`, `est_calories_kcal`.
- `WorkoutSession` = `WorkoutSessionSummary` + `session_rpe`, `notes`, `exercises`.
- `StartSessionRequest`: `{ name?: string; notes?: string }`. `AddSessionExerciseRequest`: `{ exercise_id: number; added_via: 'manual'; notes?: string }`.
- `CreateSetRequest`: `{ set_type: 'working'; source: 'manual'; reps?: number; weight_kg?: number; duration_seconds?: number }`.
- `FinishSessionRequest`: `{ status: 'completed' | 'abandoned' }`.
- `ExerciseAlternative`: `id`, `slug`, `name`, `difficulty_rank`, `is_curated`, `muscle_overlap`, `score`.

**Store** `src/store/active-workout.ts` (zustand, chỉ trong bộ nhớ, Q4):
- `useActiveWorkout` gồm state `sessionId`, `planId`, `planDayId`, `targets: Record<string, PlanExerciseTarget>`, `readyEndsAt: number | null`, `restEndsAt: number | null`.
- Các hàm:
  - `begin({ sessionId, planId, planDayId, targets, now })`: đặt `readyEndsAt = now + READY_SECONDS*1000`, `restEndsAt = null`;
  - `clearReady()`;
  - `startRest(seconds, now)`: `restEndsAt = now + seconds*1000`;
  - `addRest(seconds)`: `restEndsAt += seconds*1000`;
  - `clearRest()`;
  - `reset()`: về giá trị ban đầu, mọi field `null`/`{}`.

**Hook** (`src/hooks/workout/`), query key cố định:
- `usePlanTemplates`: `['plan-templates']`. `useWorkoutPlans`: `['workout-plans']`.
- `useWeekSchedules(from, to)`: `['scheduled-workouts', from, to]`.
- `useMuscleRecovery`: `['recovery','muscle-groups']` (trùng key của `fe-dashboard`, dùng chung cache). `useReadyMuscles`: `['recovery','muscle-groups','ready']`.
- `useInProgressSession`: `['workout-sessions','in-progress']`. `useWorkoutSession(id)`: `['workout-sessions', id]`. `usePreviousSessions`: danh sách `['workout-sessions','previous']`, chi tiết `['workout-sessions', id]`.
- `useAlternatives(exerciseId)`: `['exercises', exerciseId, 'alternatives']`, `enabled` khi khung đang mở.

**Hàm thuần** `src/screens/workout/workout-format.ts`. Ngày xử lý bằng giờ địa phương hoặc chuỗi.
- `formatRepRange(min, max)`:
  - `(6,8)` → `"6–8"` (gạch nối en dash);
  - `(5,5)` → `"5"`;
  - `(10,null)` → `"10"`;
  - `(null,null)` → `""`.
- `formatPlanExerciseMeta(ex, unit)` ghép theo thứ tự:
  - `"{target_sets} hiệp × {range} rep"`, hoặc `"{target_sets} hiệp × {target_duration_seconds} giây"` khi bài theo thời gian;
  - `" × {formatWeight(target_weight_kg, unit)}"` khi có mức tạ;
  - `" • nghỉ {formatClock(rest_seconds)}"` khi `rest_seconds` khác null.
- `formatTargetSet(target, unit)`: `null` → `"—"`; bài theo thời gian → `"{d} giây"`; còn lại `"{range} rep"`, thêm `" × {formatWeight}"` khi có mức tạ.
- `formatSetValue(set, unit)`:
  - `null` → `"—"`;
  - có `reps` và `weight_kg` → `"{reps} × {formatWeight(weight_kg, unit)}"`;
  - chỉ `reps` → `"{reps} rep"`;
  - `duration_seconds` → `"{formatNumber(d,0)} giây"`;
  - `distance_m` → `"{formatNumber(m,0)} m"`.
- `todayKey(d: Date)`: ngày địa phương dạng `yyyy-mm-dd`.
- `weekRange(d: Date)`: `{ from, to }`, Thứ Hai → Chủ nhật của tuần chứa `d` (dùng `startOfWeek`).
- `secondsLeft(endsAt: number, now: number)` = `max(0, ceil((endsAt − now)/1000))`.
- `hoursUntil(iso: string, now: Date)` = `max(0, ceil((Date.parse(iso) − now.getTime())/3_600_000))`.

**Hàm thuần** `src/screens/workout/set-logic.ts`. Hằng số ghi nguồn trong comment:
- `DEFAULT_SET_COUNT = 3` (ACSM 2026, `AGENT_RESOURCES.md` §2: "2–3 set/bài"); `PREVIOUS_LOOKBACK = 5`; `READY_SECONDS = 10` (hằng số giao diện, ảnh 09; Q5).
- `buildSetRows({ targetSets, logged, previous, extraRows = 0 })` → `{ set_no, logged, previous }[]`.
  - Số hàng = `max(targetSets ?? DEFAULT_SET_COUNT, logged.length) + extraRows`.
  - `logged` và `previous` được sắp theo `set_no` tăng dần rồi ghép theo **vị trí** (hàng thứ i lấy phần tử thứ i). `set_no` của hàng = i + 1.
- `isDurationTarget(target)` = `target?.target_duration_seconds != null && target.target_reps_min == null`.
- `prefillFor(row, target)` trả:
  - `reps = row.previous?.reps ?? target?.target_reps_max ?? target?.target_reps_min ?? null`;
  - `weight_kg = row.previous?.weight_kg ?? target?.target_weight_kg ?? null`;
  - `duration_seconds = row.previous?.duration_seconds ?? target?.target_duration_seconds ?? null`.
- `parseSetInput({ reps, weight, duration, isDuration, unit })` → `{ body }` hoặc `{ error }`:
  - `isDuration`: `duration` phải là số nguyên `/^\d+$/` trong 1–86400, ngược lại lỗi "Số giây phải là số nguyên từ 1 đến 86400". `body = { set_type: 'working', duration_seconds, source: 'manual' }`.
  - Còn lại: `reps` phải là số nguyên `/^\d+$/` trong 1–1000, ngược lại lỗi "Số rep phải là số nguyên từ 1 đến 1000".
  - `weight` trống (sau `trim`) thì KHÔNG có key `weight_kg`. Ngược lại `parseDecimalVi`; imperial đổi bằng `lbToKg`; làm tròn 2 chữ số; phải trong 0–1000 kg, ngược lại lỗi "Mức tạ phải từ 0 đến 1000 kg".
  - `body = { set_type: 'working', reps, weight_kg?, source: 'manual' }`.
- `countPendingSets(rowsByExercise: SetRow[][])` = số hàng có `logged = null`.
- `nextPending(rowsByExercise, fromIndex)` → `{ exerciseIndex, set_no }` hoặc `null`.
  - Tìm từ bài `fromIndex` trở đi, rồi quay vòng từ bài 0. Lấy hàng chưa ghi đầu tiên của bài đầu tiên còn hàng chưa ghi.
- `findPreviousSets(sessions, exerciseId, currentSessionId)`:
  - bỏ buổi `id === currentSessionId` và buổi `status ≠ completed`;
  - duyệt các buổi theo `started_at` giảm dần, lấy buổi đầu tiên có bài `exercise.id === exerciseId` với `sets` khác rỗng (nhiều bài trùng thì lấy `order_no` nhỏ nhất);
  - trả `sets` của bài đó, sắp theo `set_no`. Không có thì trả `[]`.

**Component chung mới** `src/components/common/MuscleHeatmap.tsx`. Export thêm trong `index.ts`.
- `HEATMAP_SLUGS: Record<string, Slug>` (`heatmap_region_key` → slug của `react-native-body-highlighter` 3.2, mục 6 ý 9):
  - `chest→chest`, `lats→upper-back`, `traps→trapezius`, `upper_back→upper-back`, `lower_back→lower-back`;
  - `front_delts→deltoids`, `side_delts→deltoids`, `rear_delts→deltoids`;
  - `biceps→biceps`, `triceps→triceps`, `forearms→forearm`, `abs→abs`, `obliques→obliques`;
  - `quads→quadriceps`, `hamstrings→hamstring`, `glutes→gluteal`, `calves→calves`, `adductors→adductors`.
- `RECOVERY_INTENSITY = { ready: 1, recovering: 2, fatigued: 3 }`.
- `RECOVERY_LABELS = { fatigued: 'Cần nghỉ', recovering: 'Đang hồi phục', ready: 'Sẵn sàng' }`.
- `toHeatmapData(items)` → `{ slug, intensity }[]`:
  - mỗi slug có ít nhất một item thì sinh một phần tử, với `intensity` = **max** của các item cùng slug;
  - bỏ key không có trong `HEATMAP_SLUGS`;
  - sắp theo `slug` tăng dần (so sánh chuỗi).
- `MuscleHeatmap`, props `{ items: MuscleRecoveryStatus[] }`:
  - render 2 `Body` (default export của thư viện), `side="front"` và `side="back"`, cùng `data={toHeatmapData(items)}` và `colors={[theme.primary, theme.badgeYellow, theme.flame]}`;
  - chú giải 3 nhãn `RECOVERY_LABELS` theo thứ tự fatigued, recovering, ready;
  - khối ngoài có `accessibilityLabel="Bản đồ phục hồi: {số item fatigued} nhóm cần nghỉ, {số item recovering} nhóm đang hồi phục"`.

### 2.4. Nhãn và thông điệp (test khẳng định đúng các chuỗi này)

Nút (`accessibilityLabel` = chữ trên nút): "Tiếp tục", "Xem buổi tập", "Dùng giáo án", "Bắt đầu", "Xếp lịch", "Đổi bài {tên bài}", "Đóng", "Tiếp tục buổi dở", "Vẫn xếp lịch", "Chọn ngày khác", "Bắt đầu ngay", "Xác nhận hiệp {n}", "Xoá hiệp {n}", "Thêm hiệp", "+20s", "Bỏ qua", "Kết thúc buổi tập", "Kết thúc", "Tập tiếp", "Huỷ buổi tập", "Về trang chủ", "Thử lại", "Quay lại". Chip: "Buổi {day_no}", tên bài trong buổi.

Ô nhập: "Ngày tập (dd/mm/yyyy)", "Số rep", "Mức tạ" (suffix "kg"/"lb"), "Số giây".

Tiêu đề: "Tập luyện", "Mục tiêu tuần", "Hôm nay", "Giáo án của tôi", "Giáo án mẫu", "Trạng thái phục hồi", "Buổi tập đang dở", "Xếp lịch tập", "Nhóm cơ chưa hồi phục", "ĐÃ SẴN SÀNG TẬP!", "NGHỈ", "Hoàn thành!", "Phục hồi cơ".

| Ngữ cảnh | Điều kiện (rẽ nhánh theo `getErrorCode`, không so `message`) | Thông điệp |
|---|---|---|
| Trang chủ | thiếu `workout:manage_own` | Bạn không có quyền dùng tính năng tập luyện |
| Mọi màn/thao tác | `permission_denied` (403) | Bạn không có quyền thực hiện thao tác này |
| Bắt đầu buổi | `session_already_in_progress` (409) | Bạn đang có một buổi tập chưa kết thúc |
| Bắt đầu buổi | `exercise_not_found` (404) | Một bài tập trong giáo án không còn dùng được |
| Màn đang tập, tổng kết | `workout_session_not_found` (404) | Không tìm thấy buổi tập |
| Ghi hiệp | `session_not_in_progress` (409) | Buổi tập đã kết thúc, không ghi thêm được |
| Xếp lịch | `validation_error` có `details[].code = "muscle_not_recovered"` | Khung "Nhóm cơ chưa hồi phục" kèm từng `details[].message` |
| Xếp lịch | `validation_error`, `details[].field = "scheduled_date"` | `details[].message` dưới ô ngày |
| Mọi thao tác khác | `validation_error` khác, `network_error`, mã khác | `getErrorMessage(err)` (lỗi mạng: "Không kết nối được máy chủ") |
| Dự đoán phục hồi | mọi lỗi (vd `service_unavailable` 503) | Chưa cập nhật được trạng thái phục hồi |
| Client | ngày sai dạng hoặc không có thật | Ngày tập phải có dạng dd/mm/yyyy |
| Client | rep / mức tạ / số giây sai | Theo `parseSetInput` ở 2.3 |
| Rỗng | lịch hôm nay / giáo án / mẫu / phục hồi / bài thay / dự đoán | Hôm nay chưa có lịch tập · Bạn chưa có giáo án · Chưa có giáo án mẫu · Chưa có dữ liệu phục hồi · Không có bài thay thế · Buổi tập chưa có hiệp tính tải phục hồi |
| Phục hồi | mọi nhóm `ready` | Mọi nhóm cơ đã sẵn sàng tập |
| Chi tiết giáo án | không tìm thấy `id` | Không tìm thấy giáo án |
| Tổng kết | `status = abandoned` | Buổi tập đã huỷ |

Thông điệp của mã có thông điệp riêng lấy qua `screenErrorMessage(err, { … })`.

### 2.5. File được thêm/sửa

- Thêm:
  - `src/screens/home/*` (component con của trang chủ);
  - `src/screens/workout/*` (màn hình, component riêng, `workout-format.ts`, `set-logic.ts`, `start-plan-day.ts`);
  - `src/services/workout.ts`, `src/types/workout.ts`, `src/hooks/workout/*`, `src/store/active-workout.ts`;
  - `src/components/common/MuscleHeatmap.tsx`;
  - route `src/app/workout/_layout.tsx`, `plans/[id].tsx`, `schedule.tsx`, `session/[id].tsx`, `summary/[id].tsx`;
  - test `__tests__/fe-workout-*.test.ts(x)`.
- Sửa:
  - `src/screens/home/HomeScreen.tsx`: giữ nguyên `export function HealthCard`;
  - `src/components/common/index.ts`: chỉ thêm dòng export `MuscleHeatmap`, `toHeatmapData`, `HEATMAP_SLUGS`, `RECOVERY_LABELS`, `RECOVERY_INTENSITY`.

## 3. Ngoài phạm vi

- Thanh tìm kiếm, chip "Cơ thể tập trung", banner "Tạo giáo án của riêng bạn" (soạn giáo án tự do) trên trang chủ (Q8).
- Xem buổi và bài của giáo án mẫu trước khi nhân bản, xem chi tiết giáo án qua `GET /workout-plans/{id}`, sửa hoặc xoá giáo án, đổi bài vĩnh viễn trong giáo án (Q2).
- Sửa, huỷ, dời lịch đã xếp (`PATCH/DELETE /scheduled-workouts/{id}` chưa có). Xếp lịch buổi tự do (chỉ `title`).
- Gắn buổi tập với lịch (`scheduled_workout_id`) và `added_via = 'plan'` (Q1).
- Nút "AI đếm rep và chỉnh tư thế" và mọi màn camera (`fe-ai-trainer`, Q7). Sửa hiệp đã ghi (PATCH), loại hiệp khác `working`, superset.
- Màn "Báo cáo phục hồi" dài hạn (`GET /recovery/predictions`), PR trong tổng kết, sửa buổi sau khi kết thúc.
- Ảnh và GIF bài tập (`/exercises/{id}`, `/media`) (Q6). Chuỗi ngày trên `ScreenHeader` (Q10).
- Lưu trạng thái buổi tập (mục tiêu, đồng hồ) khi app bị tắt hẳn (Q4). `GET /dashboard` (không cần cho các màn trên, mục 6 ý 1).
- Sửa file core, thêm thư viện. Kiểm tra giao diện bằng ảnh: owner mở app trên điện thoại sau khi merge (`frontend-standards.md` §7).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/frontend-standards.md` (toàn bộ; đặc biệt §2, §3, §4, §5, §6, §8.1–§8.3, §9).
- `docs/ui-refs/home-workout/README.md`. Mở ảnh 01, 03, 04, 07 (trang chủ), 08 (chi tiết giáo án), 09 (sẵn sàng), 10 (nghỉ), 11 (thẻ số liệu cho tổng kết).
- `AGENT_RESOURCES.md` §0 (ý 3: không bịa số liệu), §2 (mặc định ACSM 2026), §3.1 (luồng ghi buổi tập), §3.3 (muscle map).
- `docs/architecture/Claude_api_respone.md` §1, §3, §4, §5, §10, §10.3. `docs/architecture/04-auth-strategy.md` §7 (ý 7).
- Spec `docs/features/workout-routine.md` (§2, §6 ý 3–9, Q1–Q4, Q6), `docs/features/fe-dashboard.md` §5 (quy ước test), `docs/features/fe-auth.md` §6 (đơn vị, `useMe`).
- Schema và endpoint backend thật:
  - `backend/app/schemas/workout.py`, `workout_routine.py`, `schedule.py`, `recovery.py`, `catalog.py` (`PlanTemplateSummaryResponse`, `ExerciseAlternativeResponse`);
  - `backend/app/api/v1/endpoints/workout_sessions.py`, `workout_routine.py`, `catalog.py`.
- `frontend/node_modules/react-native-body-highlighter/dist/index.d.ts` (kiểu `Slug`, `BodyProps`).
- Seed:
  - `database/postgresql/seeds/05_plan_templates.sql` (tên, buổi, bài của T1, T2), `02_reference.sql` (18 `heatmap_region_key`), `03_exercises.sql` (tên tiếng Việt, `supports_ai_tracking`), `01_rbac.sql` (role `user` có `workout:manage_own`, `plan_template:read`, `exercise:read`; `content_editor` không có `workout:manage_own`);
  - `docs/database/test-dataset.md` §1, §2 (demo, dung, inprogress, newbie, other).
- Code: `src/components/common/*` (đặc biệt `HeroCard`, `WeekStrip`, `CountdownRing`, `FullscreenTimer`, `DetailSheet`, `TextField`, `Chip`, `StateViews`), `src/hooks/auth/useMe.ts`, `src/utils/format.ts`, `src/utils/units.ts`, `src/screens/profile/screen-error.ts`, `src/app/account/_layout.tsx`, `__tests__/home-screen.test.tsx`, `__tests__/fe-auth-goals.test.tsx` (mẫu mock service, `expo-router`, QueryClient).

**Giao diện** (agent mở ảnh để đối chiếu; không viết TC kiểu "giống ảnh"):
- Trang chủ (ảnh 01, 03, 04, 07):
  - `ScreenHeader` "Tập luyện", nền `background`; mỗi mục cách nhau 32, lề 16;
  - "Mục tiêu tuần" là thẻ `surface` bo `card` chứa `WeekStrip`;
  - "Giáo án mẫu" là `ScrollView` ngang các `HeroCard` (thẻ thứ hai có thể `tone="orange"`);
  - "Giáo án của tôi" là các `ListItem` trong thẻ trắng lớn, có mũi tên tròn (ảnh 04);
  - thẻ "Buổi tập đang dở" nền `primarySoft`.
- Chi tiết giáo án (ảnh 08): `DetailSheet`; dòng thông số có icon; chip buổi dùng `Chip`; danh sách bài hiện **số hiệp × rep × kg**; nút "Đổi bài" là icon `swap-horizontal` ≥ 44 pt; `GradientButton` "Bắt đầu" ở cuối.
- Sẵn sàng (ảnh 09): "ĐÃ SẴN SÀNG TẬP!" chữ `display` màu `primary`, `CountdownRing` ở giữa.
- Nghỉ (ảnh 10): `FullscreenTimer`.
- Bảng hiệp: 4 cột, hàng đã ghi có dấu tick `primary`, giá trị điền sẵn màu `textMuted`.
- `MuscleHeatmap`: hai hình trước/sau đặt cạnh nhau; chú giải chấm màu `flame` / `badgeYellow` / `primary`.
- Có chế độ tối qua `useTheme()`. Không viết cứng màu hay số pixel. Không dùng logo, ảnh người mẫu, quảng cáo của app mẫu.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test jest có ID ở đầu tên (`it('FEWO-01 …')`) và mọi test đó pass.

Quy ước chung:
- Không gọi backend thật.
  - Test màn hình dùng `jest.mock('@/services/workout')` và `jest.mock('@/services/auth')` (`getMe`).
  - Riêng FEWO-04 kiểm tầng service bằng `jest.spyOn(api, 'get' | 'post' | 'delete')`.
- `jest.mock('expo-router', …)` cung cấp:
  - `router.push`, `router.replace`, `router.back` (`jest.fn`);
  - `useLocalSearchParams` (đặt theo từng test);
  - `Redirect`, `Stack`.
- Mỗi test bọc trong `QueryClientProvider` với `new QueryClient({ defaultOptions: { queries: { retry: false } } })`.
  - Đặt `useSession.setState({ status: 'signedIn', … })`; `beforeEach` gọi `useActiveWorkout.getState().reset()`.
  - Spy `invalidateQueries` trên QueryClient của test khi cần.
- `react-native-body-highlighter` được mock **trong file test**: `jest.mock('react-native-body-highlighter', () => ({ __esModule: true, default: jest.fn(() => null) }))`. Không sửa `jest.setup.ts`.
- Thời điểm hiện tại `NOW` = `new Date(2026, 10, 26, 9, 0)` (Thứ Năm, giờ máy), đặt qua `jest.useFakeTimers({ now: NOW })` hoặc `jest.setSystemTime`.
  - FEWO-17 và FEWO-20 dùng `jest.advanceTimersByTime`.
  - FEWO-23 dùng `NOW_Z = new Date('2026-11-26T03:00:00Z')`.
- Lỗi API giả là `AxiosError` có `response = { status, data: { error: { code, message, details, request_id } } }`. Lỗi mạng là `AxiosError` không có `response`.
- Mọi danh sách giả có `pagination: { next_cursor: null, has_more: false }`.
- **Dữ liệu giả** (theo seed; UUID dạng chuỗi tuỳ ý trong test; ID bài tập là số giả, riêng `26` = `barbell-bench-press` như ví dụ schema):
  - **me demo**: `id "5eed0000-0000-4000-8000-000000000003"`, `display_name "An"`, `unit_system "metric"`, `permissions ["exercise:read","equipment:read","muscle_group:read","plan_template:read","workout:manage_own","body_metric:manage_own","report:export_own","ai:use"]`.
    - **me other**: như demo nhưng `unit_system "imperial"`.
    - **me editor**: `roles ["content_editor"]`, `permissions ["exercise:read","plan_template:read","plan_template:manage","media:upload"]`.
  - **Bài**:
    - `BENCH` = `{ id 26, slug "barbell-bench-press", name "Đẩy ngực với tạ đòn", supports_ai_tracking true }`;
    - `INCLINE` = `{ id 28, "incline-dumbbell-press", "Đẩy ngực dốc lên tạ đơn", false }`;
    - `PULLUP` = `{ id 38, "pull-up", "Hít xà đơn", true }`;
    - `SQUAT` = `{ id 15, "barbell-back-squat", "Squat với tạ đòn", true }`;
    - `PLANK` = `{ id 50, "plank", "Plank", true }`.
  - **plan PPL**: `id "plan-ppl"`, `name "PPL của An"`, `description "Chia nhóm cơ theo kiểu đẩy – kéo – chân, 3 hoặc 6 buổi/tuần, tập trung tăng cơ."`, `source_plan_id "5eed1000-0000-4000-8000-000000000002"`, `duration_weeks 12`, `status "active"`. `days`:
    - `day-push` (1, "Push – Ngực/Vai/Tay sau"): `pe-1` BENCH (`target_sets 4`, `6–8`, `target_rpe 8`, `rest_seconds 150`, tempo 3/1/1/0, `target_weight_kg null`) và `pe-2` INCLINE (`3`, `8–10`, `rest_seconds 120`);
    - `day-pull` (2, "Pull – Lưng/Tay trước"): PULLUP (`4`, `6–8`, `rest 120`);
    - `day-legs` (3, "Legs – Chân/Mông"): SQUAT (`4`, `6–8`, `rest 180`).
  - **plan cũ**: `id "plan-old"`, `name "PPL (giai đoạn trước)"`, `status "archived"`. **plan nháp**: `id "plan-draft"`, `name "Giáo án cho khách mới (nháp)"`, `status "draft"`, 1 buổi, `duration_weeks null`.
  - **templates**:
    - `T1` = `{ id "5eed1000-0000-4000-8000-000000000001", name "Full Body cho người mới", difficulty { id 1, code "beginner", name "Cơ bản", rank 1 }, duration_weeks 8, day_count 2 }`;
    - `T2` = `{ id "…0002", name "Push / Pull / Legs", difficulty { 2, "intermediate", "Trung cấp", 2 }, duration_weeks 12, day_count 3 }`.
  - **week schedules** (tuần 23–29/11/2026). `PUSH_REF` = `{ id "day-push", plan_id "plan-ppl", plan_name "PPL của An", day_no 1, name "Push – Ngực/Vai/Tay sau" }`; `LEGS_REF` tương tự với `day-legs`.
    - `sc-1` `2026-11-23`, `planned`, `plan_day PUSH_REF`, `is_completed true`, `workout_session_id "ws-old"`;
    - `sc-2` `2026-11-24`, `skipped`, `notes "Bận việc đột xuất"`;
    - `sc-3` `2026-11-26`, `planned`, `title "Tập bù Push"`, `plan_day PUSH_REF`, `recovery_warning_ack_at "2026-11-25T02:00:00Z"`;
    - `sc-4` `2026-11-26`, `planned`, `title "Chạy bộ công viên"`, `plan_day null`;
    - `sc-5` `2026-11-28`, `planned`, `plan_day LEGS_REF`.
    - Mọi lịch không ghi khác thì `is_completed false`.
  - **recovery demo**:
    - `{ muscle_group_id 1, muscle_code "chest", muscle_name "Ngực", heatmap_region_key "chest", recovery_status "fatigued", recovery_pct 2, remaining_hours 59 }`;
    - `{ 18, "triceps", "Tay sau", "triceps", "recovering", 60, 10 }`;
    - `{ 17, "biceps", "Tay trước", "biceps", "ready", 100, 0 }`.
  - **ws-cur**: `in_progress`, `name "Push – Ngực/Vai/Tay sau"`, `started_at "2026-11-26T02:00:00Z"`, `exercises`: `se-1` (BENCH, `order_no 1`, `sets []`) và `se-2` (INCLINE, `order_no 2`, `sets []`).
    - **TARGETS** = `{ "se-1": target của pe-1, "se-2": target của pe-2 }`.
  - **ws-prev**: `completed`, `started_at "2026-11-23T02:00:00Z"`, bài BENCH với 3 hiệp `{ set_no 1, reps 8, weight_kg 60 }`, `{ 2, 8, 60 }`, `{ 3, 7, 60 }`.
  - **ws-done**: như ws-cur nhưng `status "completed"`, `duration_minutes 52.4`, `total_volume_kg 1440`, `completed_set_count 3`, `total_reps 24`, `est_calories_kcal 250`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FEWO-01 | `workout-format.ts` (định dạng) | `formatRepRange` với (6,8), (5,5), (10,null), (null,null). `formatPlanExerciseMeta`: pe-1 metric; pe-1 với `target_weight_kg 60` metric và imperial; plank `{ target_sets 3, target_reps_min null, target_duration_seconds 30, rest_seconds 60 }`; pe-1 với `rest_seconds null`. `formatTargetSet`: target pe-1, plank, pe-1 có 60 kg, `null`. `formatSetValue`: `{reps 8, weight_kg 60}` metric và imperial, `{reps 12, weight_kg null}`, `{reps null, duration_seconds 30}`, `{reps null, distance_m 5000}`, `null` | Lần lượt: `"6–8"`, `"5"`, `"10"`, `""`. `"4 hiệp × 6–8 rep • nghỉ 02:30"`, `"4 hiệp × 6–8 rep × 60 kg • nghỉ 02:30"`, `"4 hiệp × 6–8 rep × 132,3 lb • nghỉ 02:30"`, `"3 hiệp × 30 giây • nghỉ 01:00"`, `"4 hiệp × 6–8 rep"`. `"6–8 rep"`, `"30 giây"`, `"6–8 rep × 60 kg"`, `"—"`. `"8 × 60 kg"`, `"8 × 132,3 lb"`, `"12 rep"`, `"30 giây"`, `"5.000 m"`, `"—"` |
| FEWO-02 | `workout-format.ts` (thời gian) và `set-logic.ts` | `todayKey(new Date(2026,10,26,23,30))`. `weekRange` với `new Date(2026,10,29,9)`, `new Date(2026,10,30,0,5)`, `new Date(2027,0,1,12)`. `secondsLeft(10_000, 0)`, `(10_000, 9_001)`, `(0, 5_000)`. `hoursUntil("2026-11-28T15:00:00Z", new Date("2026-11-26T03:00:00Z"))`, `("2026-11-26T03:30:00Z", …)`, `("2026-11-25T00:00:00Z", …)`. `buildSetRows`: (a) `targetSets 4`, logged [`{set_no 1}`], previous 3 hiệp ws-prev; (b) `targetSets null`, logged [], previous []; (c) `targetSets 2`, logged 3 hiệp; (d) như (a) + `extraRows 1`. `prefillFor` với hàng 1 của (a) + target pe-1, hàng 4 của (a) + target pe-1, hàng 1 của (b) + `null`. `parseSetInput`: `{reps "8", weight "62,5"}` metric; `{reps "8", weight ""}`; `{reps "8", weight "135"}` imperial; `{isDuration, duration "45"}`; reps `"0"`, `"abc"`, `"8,5"`; weight `"1001"`; duration `"0"`. `countPendingSets([(a), (b)])`. `nextPending([(a), (b)], 1)`, `nextPending` khi mọi hàng đã ghi. `findPreviousSets([ws-cur, ws-prev], 26, "ws-cur")`, `findPreviousSets([ws-prev], 99, "ws-cur")` | `"2026-11-26"`. `{from "2026-11-23", to "2026-11-29"}`, `{"2026-11-30","2026-12-06"}`, `{"2026-12-28","2027-01-03"}`. `10`, `1`, `0`. `60`, `1`, `0`. (a) 4 hàng, `set_no` 1–4, hàng 1 có `logged`, hàng 4 có `previous null`; (b) 3 hàng (`DEFAULT_SET_COUNT`); (c) 3 hàng; (d) 5 hàng. `prefillFor`: `{reps 8, weight_kg 60, duration_seconds null}`; `{reps 8, weight_kg null, duration_seconds null}` (`target_reps_max`); `{reps null, weight_kg null, duration_seconds null}`. `parseSetInput`: `{body {set_type "working", reps 8, weight_kg 62.5, source "manual"}}`; body không có key `weight_kg`; `weight_kg 61.23`; `{body {set_type "working", duration_seconds 45, source "manual"}}`; 3 ca `{error "Số rep phải là số nguyên từ 1 đến 1000"}`; `{error "Mức tạ phải từ 0 đến 1000 kg"}`; `{error "Số giây phải là số nguyên từ 1 đến 86400"}`. `countPendingSets` = `6`. `nextPending` = `{exerciseIndex 1, set_no 1}`, rồi `null`. `findPreviousSets` trả 3 hiệp của ws-prev theo `set_no` 1, 2, 3; ca sau trả `[]` |
| FEWO-03 | `MuscleHeatmap`, `toHeatmapData` | `toHeatmapData` với `[chest fatigued, front_delts recovering, side_delts fatigued, triceps ready, lats ready, upper_back recovering, {heatmap_region_key "khong-co", fatigued}]`. Render `<MuscleHeatmap items={recovery demo} />` với `Body` đã mock | `toHeatmapData` trả đúng `[{slug "chest", intensity 3}, {slug "deltoids", intensity 3}, {slug "triceps", intensity 1}, {slug "upper-back", intensity 2}]`. `Object.keys(HEATMAP_SLUGS).length == 18`. `Body` được gọi 2 lần, props có `side` lần lượt `"front"` và `"back"`, cả hai có `data` = `[{chest,3},{biceps,1},{triceps,2}]` theo thứ tự slug (`biceps`, `chest`, `triceps`) và `colors` = `["#1E5EFF", "#FFD84D", "#FF4D4F"]`. Có `getByLabelText("Bản đồ phục hồi: 1 nhóm cần nghỉ, 1 nhóm đang hồi phục")`. Hiện "Cần nghỉ", "Đang hồi phục", "Sẵn sàng" |
| FEWO-04 | `src/services/workout.ts` | `jest.spyOn(api, …)` trả `{ data: X }` (`delete` trả `{ data: "" }`). Gọi 15 hàm ở bảng 2.3: `listPlanTemplates({limit:20})`, `listWorkoutPlans({limit:100})`, `createWorkoutPlan({source_plan_id: T1.id})`, `listSchedules({from:"2026-11-23", to:"2026-11-29", limit:100})`, `createSchedule({scheduled_date:"2026-11-27", plan_day_id:"day-push", acknowledge_recovery_warning:true})`, `listMuscleRecovery({limit:100})`, `listSessions({status:"in_progress", limit:1})`, `getSession("ws-cur")`, `startSession({name:"Push – Ngực/Vai/Tay sau"})`, `addSessionExercise("ws-cur", {exercise_id:26, added_via:"manual"})`, `createSet("ws-cur","se-1",{set_type:"working", reps:8, weight_kg:60, source:"manual"})`, `deleteSet("ws-cur","se-1",101)`, `finishSession("ws-cur",{status:"completed"})`, `predictRecovery("ws-cur")`, `listExerciseAlternatives(26,{limit:5})` | Gọi đúng lần lượt: `api.get("/plan-templates", {params:{limit:20}})`; `api.get("/workout-plans", {params:{limit:100}})`; `api.post("/workout-plans", {source_plan_id: T1.id})`; `api.get("/scheduled-workouts", {params:{from:"2026-11-23", to:"2026-11-29", limit:100}})`; `api.post("/scheduled-workouts", {…đúng body})`; `api.get("/recovery/muscle-groups", {params:{limit:100}})`; `api.get("/workout-sessions", {params:{status:"in_progress", limit:1}})`; `api.get("/workout-sessions/ws-cur")`; `api.post("/workout-sessions", {name:…})`; `api.post("/workout-sessions/ws-cur/exercises", {exercise_id:26, added_via:"manual"})`; `api.post("/workout-sessions/ws-cur/exercises/se-1/sets", {…})`; `api.delete("/workout-sessions/ws-cur/exercises/se-1/sets/101")`; `api.post("/workout-sessions/ws-cur/finish", {status:"completed"})`; `api.post("/workout-sessions/ws-cur/predict-recovery")` (đúng 1 tham số); `api.get("/exercises/26/alternatives", {params:{limit:5}})`. Mỗi hàm trả đúng `X` (không `.data.data`); `deleteSet` trả `undefined` |
| FEWO-05 | Trang chủ: tải, lỗi, quyền | (a) `getMe` không bao giờ resolve. (b) `getMe` lần 1 reject lỗi mạng, lần 2 trả demo; bấm "Thử lại". (c) `getMe` trả editor. (d) `getMe` trả demo bỏ `plan_template:read`. (e) demo; `listWorkoutPlans` lần 1 reject lỗi mạng, lần 2 trả `[PPL]`; các hàm khác trả dữ liệu demo; bấm "Thử lại" | (a) có `getByLabelText("Đang tải...")`. (b) hiện "Không kết nối được máy chủ"; sau khi bấm thì `getMe` được gọi 2 lần và hiện "Mục tiêu tuần". (c) hiện "Bạn không có quyền dùng tính năng tập luyện"; `listSchedules`, `listWorkoutPlans`, `listPlanTemplates`, `listMuscleRecovery`, `listSessions` đều không được gọi. (d) `queryByText("Giáo án mẫu")` là `null`, `listPlanTemplates` không được gọi, "Giáo án của tôi" vẫn hiện. (e) hiện "Không kết nối được máy chủ" trong mục giáo án, đồng thời "Mục tiêu tuần" và "Trạng thái phục hồi" vẫn hiện; sau khi bấm thì hiện "PPL của An" |
| FEWO-06 | Trang chủ: Mục tiêu tuần và Hôm nay | `NOW`; demo; `listSchedules` trả week schedules; `listWorkoutPlans` trả `[PPL]`. (b) `listSchedules` trả `[]`. (c) `listSchedules` trả `[sc-4, {id "sc-9", scheduled_date "2026-11-26", status "planned", title null, plan_day {id "t1-d1", plan_id T1.id, plan_name "Full Body cho người mới", day_no 1, name "Toàn thân A"}}]` (lịch xếp thẳng từ giáo án mẫu như persona dung) | `listSchedules` được gọi với `{from:"2026-11-23", to:"2026-11-29", limit:100}`. Hiện "Đã tập 1/4 buổi theo lịch" và `getByLabelText("T2 ngày 23, đã tập")`. "Hôm nay" hiện "Tập bù Push" kèm "PPL của An" và "Đã xác nhận tập dù nhóm cơ chưa hồi phục", cùng "Chạy bộ công viên" kèm "Buổi tự do". `queryByText("Legs – Chân/Mông")` là `null`. Có đúng 1 nút "Xem buổi tập"; bấm thì `router.push("/workout/plans/plan-ppl?day=day-push")`. (b) hiện "Hôm nay chưa có lịch tập" và "Đã tập 0/0 buổi theo lịch". (c) hiện "Toàn thân A" kèm "Full Body cho người mới"; `queryByLabelText("Xem buổi tập")` là `null` |
| FEWO-07 | Trang chủ: giáo án của tôi, giáo án mẫu, rỗng | (a) demo; `listWorkoutPlans` trả `[PPL, plan cũ, plan nháp]`; `listPlanTemplates` trả `[T1, T2]`. Bấm "PPL của An". (b) newbie (me demo); mọi danh sách trả `[]` | `listWorkoutPlans` được gọi với `{limit:100}`, `listPlanTemplates` với `{limit:20}`. (a) hiện "PPL của An" kèm "3 buổi • 12 tuần"; "Giáo án cho khách mới (nháp)" kèm "1 buổi" và "Nháp"; `queryByText("PPL (giai đoạn trước)")` là `null`. Hiện "Full Body cho người mới", "CƠ BẢN", "8 tuần", "2 buổi", "Push / Pull / Legs", "TRUNG CẤP", "12 tuần", "3 buổi"; có 2 nút "Dùng giáo án". Bấm thì `router.push("/workout/plans/plan-ppl")`. (b) hiện "Bạn chưa có giáo án", "Chưa có giáo án mẫu", "Hôm nay chưa có lịch tập", "Chưa có dữ liệu phục hồi"; không có "Buổi tập đang dở" |
| FEWO-08 | Trang chủ: nhân bản giáo án mẫu | Như FEWO-07 (a). `createWorkoutPlan` trả promise tự điều khiển; bấm nút "Dùng giáo án" đầu tiên 2 lần khi còn chờ, rồi resolve `{…PPL, id "plan-new"}`. Sau đó (lần lượt, mỗi lần render lại) reject: 422 `validation_error` (`message "Giáo án mẫu không dùng được"`, `details [{field "source_plan_id", …}]`); 403 `permission_denied`; lỗi mạng | `createWorkoutPlan` được gọi đúng 1 lần với đúng `{ source_plan_id: "5eed1000-0000-4000-8000-000000000001" }`. Sau khi resolve: `invalidateQueries` được gọi với `queryKey ["workout-plans"]`; `router.push("/workout/plans/plan-new")` được gọi 1 lần. Các ca lỗi hiện lần lượt "Giáo án mẫu không dùng được", "Bạn không có quyền thực hiện thao tác này", "Không kết nối được máy chủ"; `router.push` không được gọi |
| FEWO-09 | Trang chủ: buổi dở và phục hồi | demo. (a) `listSessions` trả `[ws-cur (summary)]`; bấm "Tiếp tục". (b) `listMuscleRecovery` trả recovery demo. (c) trả 2 nhóm đều `ready`. (d) lần 1 reject lỗi mạng, lần 2 trả recovery demo; bấm "Thử lại" trong mục | `listSessions` được gọi với `{status:"in_progress", limit:1}`; `listMuscleRecovery` với `{limit:100}`. (a) hiện "Buổi tập đang dở" và "Push – Ngực/Vai/Tay sau"; bấm thì `router.push("/workout/session/ws-cur")`. (b) có `getByLabelText("Bản đồ phục hồi: 1 nhóm cần nghỉ, 1 nhóm đang hồi phục")`; hiện "Ngực", "Cần nghỉ • còn 59 giờ", "Tay sau", "Đang hồi phục • còn 10 giờ"; "Ngực" đứng trước "Tay sau"; `queryByText("Tay trước")` là `null`. (c) hiện "Mọi nhóm cơ đã sẵn sàng tập". (d) hiện "Không kết nối được máy chủ" trong mục, "Mục tiêu tuần" vẫn hiện; sau khi bấm thì hiện "Ngực" |
| FEWO-10 | Chi tiết giáo án (`PlanDetailScreen`) | me demo; `listWorkoutPlans` trả `[PPL]`. (a) params `{id:"plan-ppl"}`. (b) bấm Chip "Buổi 3". (c) params `{id:"plan-ppl", day:"day-legs"}`. (d) params `{id:"khong-co"}`; bấm "Quay lại". (e) `listWorkoutPlans` không bao giờ resolve; rồi ca lần 1 reject lỗi mạng, lần 2 trả `[PPL]`, bấm "Thử lại". (f) ở (a) bấm "Xếp lịch" | (a) hiện "PPL của An", mô tả, "3 buổi • 12 tuần". Có Chip "Buổi 1", "Buổi 2", "Buổi 3"; "Buổi 1" có `accessibilityState.selected = true`. Hiện "Push – Ngực/Vai/Tay sau", "Đẩy ngực với tạ đòn" kèm "4 hiệp × 6–8 rep • nghỉ 02:30", "Đẩy ngực dốc lên tạ đơn" kèm "3 hiệp × 8–10 rep • nghỉ 02:00"; đúng 1 chữ "AI". Có nút "Bắt đầu". (b) hiện "Legs – Chân/Mông", "Squat với tạ đòn" kèm "4 hiệp × 6–8 rep • nghỉ 03:00". (c) "Buổi 3" có `selected = true` ngay từ đầu. (d) hiện "Không tìm thấy giáo án"; `router.back` được gọi. (e) có `getByLabelText("Đang tải...")`; ca lỗi hiện "Không kết nối được máy chủ", sau khi bấm thì hiện "PPL của An". (f) `router.push` được gọi với `{ pathname: "/workout/schedule", params: { plan_day_id: "day-push", day_name: "Push – Ngực/Vai/Tay sau" } }` |
| FEWO-11 | Chi tiết giáo án: đổi bài thay thế | Như FEWO-10 (a). (a) `listExerciseAlternatives` trả `[{id 29, slug "machine-chest-press", name "Đẩy ngực máy", difficulty_rank 1, is_curated true, muscle_overlap 1, score 1.55}, {id 27, slug "dumbbell-bench-press", name "Đẩy ngực tạ đơn", …}]`; bấm "Đổi bài Đẩy ngực với tạ đòn", rồi bấm "Đẩy ngực máy". (b) trả `[]`. (c) reject lỗi mạng. (d) me demo bỏ `exercise:read` | (a) `listExerciseAlternatives` được gọi với `(26, {limit:5})`; sau khi chọn: hiện "Đẩy ngực máy" kèm "Thay cho Đẩy ngực với tạ đòn • 4 hiệp × 6–8 rep • nghỉ 02:30"; `queryByText("Đẩy ngực tạ đơn")` là `null` (khung đã đóng); không còn chữ "AI" trên bài đã đổi. (b) hiện "Không có bài thay thế". (c) hiện "Không kết nối được máy chủ" trong khung, kèm "Thử lại". (d) `queryByLabelText(/^Đổi bài/)` là `null`; `listExerciseAlternatives` không được gọi |
| FEWO-12 | Bắt đầu buổi tập thành công (`startPlanDay`) | Như FEWO-10 (a); `NOW`. `startSession` trả promise tự điều khiển, resolve `{…ws-cur, id "ws-new", exercises []}`. `addSessionExercise` resolve lần lượt `{id "se-1", exercise BENCH, …}` và `{id "se-2", exercise INCLINE, …}`. Bấm "Bắt đầu" 2 lần khi còn chờ. Lặp lại sau khi đổi BENCH sang "Đẩy ngực máy" (id 29) như FEWO-11 | `startSession` được gọi đúng 1 lần với `{name:"Push – Ngực/Vai/Tay sau"}`. `addSessionExercise` được gọi đúng 2 lần, theo thứ tự: `("ws-new", {exercise_id:26, added_via:"manual"})`, rồi `("ws-new", {exercise_id:28, added_via:"manual"})`; lần 2 chỉ diễn ra sau khi lần 1 resolve. `useActiveWorkout.getState()`: `sessionId "ws-new"`, `planId "plan-ppl"`, `planDayId "day-push"`, `targets["se-1"].target_sets == 4`, `targets["se-1"].rest_seconds == 150`, `targets["se-2"].target_sets == 3`, `readyEndsAt == NOW.getTime() + 10000`, `restEndsAt == null`. `invalidateQueries` được gọi với `["workout-sessions"]`; `router.replace("/workout/session/ws-new")`. Khi đã đổi bài: lần gọi đầu là `("ws-new", {exercise_id:29, added_via:"manual", notes:"Thay cho Đẩy ngực với tạ đòn"})` |
| FEWO-13 | Bắt đầu buổi tập: lỗi | Như FEWO-10 (a). (a) `startSession` reject 409 `session_already_in_progress`; `listSessions` (in_progress) trả `[ws-cur]`; bấm "Tiếp tục buổi dở". (b) `startSession` resolve `ws-new`; `addSessionExercise` lần 1 resolve, lần 2 reject 404 `exercise_not_found`. (c) `startSession` reject 403 `permission_denied`. (d) reject lỗi mạng | (a) hiện "Bạn đang có một buổi tập chưa kết thúc"; `addSessionExercise` không được gọi; bấm nút thì `router.push("/workout/session/ws-cur")`. (b) hiện "Một bài tập trong giáo án không còn dùng được"; `invalidateQueries` được gọi với `["workout-sessions"]`; `useActiveWorkout.getState().sessionId` là `null`. (c) "Bạn không có quyền thực hiện thao tác này". (d) "Không kết nối được máy chủ". Mọi ca: `router.replace` không được gọi; nút "Bắt đầu" bấm lại được |
| FEWO-14 | Xếp lịch: thành công và lỗi (`ScheduleWorkoutScreen`) | `NOW`; me demo; params `{plan_day_id:"day-push", day_name:"Push – Ngực/Vai/Tay sau"}`. (a) đổi ô ngày thành `"28/11/2026"`, bấm "Xếp lịch"; `createSchedule` resolve. (b) nhập `"31/11/2026"`, rồi `"abc"`. (c) `createSchedule` reject 422 `validation_error` với `details [{field "scheduled_date", message "Ngày tập không được trước hôm nay", code "value_error"}]`. (d) reject 403 `permission_denied`; reject lỗi mạng. (e) bấm "Quay lại" | Hiện "Xếp lịch tập" và "Push – Ngực/Vai/Tay sau"; ô "Ngày tập (dd/mm/yyyy)" ban đầu có giá trị "26/11/2026". (a) `createSchedule` được gọi đúng 1 lần với đúng `{scheduled_date:"2026-11-28", plan_day_id:"day-push"}` (không có key `acknowledge_recovery_warning`); `invalidateQueries` được gọi với `["scheduled-workouts"]`; `router.back()` được gọi. (b) cả 2 ca hiện "Ngày tập phải có dạng dd/mm/yyyy"; `createSchedule` không được gọi. (c) "Ngày tập không được trước hôm nay" nằm trong `getByTestId("field-Ngày tập (dd/mm/yyyy)")`. (d) "Bạn không có quyền thực hiện thao tác này"; "Không kết nối được máy chủ". Các ca lỗi: `router.back` không được gọi. (e) `router.back()` được gọi |
| FEWO-15 | Xếp lịch: cảnh báo phục hồi | Như FEWO-14, ngày `"27/11/2026"`. `createSchedule` lần 1 reject 422 `validation_error` (`message "Dữ liệu gửi lên không hợp lệ"`, `details [{field "acknowledge_recovery_warning", code "muscle_not_recovered", message "Ngực chưa hồi phục, dự kiến hồi phục lúc 2026-11-28T13:00:00Z"}]`), lần 2 resolve. `listMuscleRecovery` trả `[{…"lats", muscle_name "Lưng xô", "ready"}, {…"quads", muscle_name "Đùi trước", "ready"}]`. (a) bấm "Xếp lịch", rồi "Vẫn xếp lịch". (b) bấm "Xếp lịch", rồi "Chọn ngày khác" | Trước khi bấm "Xếp lịch", `listMuscleRecovery` chưa được gọi. Sau lần 1: hiện "Nhóm cơ chưa hồi phục", "Ngực chưa hồi phục, dự kiến hồi phục lúc 2026-11-28T13:00:00Z", "Nhóm cơ đang sẵn sàng: Lưng xô, Đùi trước"; `listMuscleRecovery` được gọi với `{recovery_status:"ready", limit:100}`; `router.back` chưa được gọi; `queryByText("Dữ liệu gửi lên không hợp lệ")` là `null`. (a) lần gọi 2 có đúng `{scheduled_date:"2026-11-27", plan_day_id:"day-push", acknowledge_recovery_warning:true}`; sau đó `router.back()` được gọi. (b) `queryByText("Nhóm cơ chưa hồi phục")` là `null`; `createSchedule` chỉ được gọi 1 lần |
| FEWO-16 | Đang tập: trạng thái và chuyển màn (`WorkoutSessionScreen`) | me demo; params `{id:"ws-cur"}`; `listSessions` (completed) trả `[]`. (a) `getSession` không bao giờ resolve. (b) reject 404 `workout_session_not_found`; bấm "Về trang chủ". (c) lần 1 reject lỗi mạng, lần 2 trả ws-cur; bấm "Thử lại". (d) trả ws-done. (e) trả ws-cur, store trống | (a) có `getByLabelText("Đang tải...")`. (b) hiện "Không tìm thấy buổi tập"; `router.replace("/")`. (c) hiện "Không kết nối được máy chủ"; sau khi bấm thì hiện "Bài 1/2". (d) `router.replace("/workout/summary/ws-cur")`. (e) hiện "Push – Ngực/Vai/Tay sau", "Bài 1/2"; Chip "Đẩy ngực với tạ đòn" có `selected = true`, có Chip "Đẩy ngực dốc lên tạ đơn"; không hiện "ĐÃ SẴN SÀNG TẬP!"; có nút "Xác nhận hiệp 1" |
| FEWO-17 | Đang tập: màn sẵn sàng | Fake timers tại `NOW`. `getSession` trả ws-cur. `useActiveWorkout.setState({sessionId:"ws-cur", targets: TARGETS, readyEndsAt: NOW.getTime()+10000})`. (a) render; `advanceTimersByTime(3000)`; bấm "Bắt đầu ngay". (b) render lại từ đầu; `advanceTimersByTime(10000)` | (a) hiện "ĐÃ SẴN SÀNG TẬP!", "Đẩy ngực với tạ đòn", `getByLabelText("Còn 10 giây")`; sau 3 giây có `getByLabelText("Còn 7 giây")`; sau khi bấm thì có nút "Xác nhận hiệp 1" và `readyEndsAt` là `null`. (b) sau 10 giây có "Xác nhận hiệp 1", không còn "ĐÃ SẴN SÀNG TẬP!" |
| FEWO-18 | Đang tập: bảng hiệp mục tiêu / lần trước / hôm nay | `getSession("ws-cur")` trả ws-cur, `getSession("ws-prev")` trả ws-prev; `listSessions` (completed) trả `[ws-prev]`. Store `{sessionId "ws-cur", targets TARGETS}`. (a) me demo. (b) store trống (mở lại app). (c) `se-1.sets = [{id 101, set_no 1, reps 8, weight_kg 62.5, …}]`. (d) me other (imperial) | `listSessions` được gọi với `{status:"completed", limit:5}`. (a) hiện "Hiệp", "Mục tiêu", "Lần trước", "Hôm nay"; có `getByLabelText` "Hiệp 1" … "Hiệp 4", không có "Hiệp 5". Trong "Hiệp 1" có "6–8 rep" và "8 × 60 kg"; trong "Hiệp 3" có "7 × 60 kg"; trong "Hiệp 4" có "—". Ô "Số rep" có giá trị "8", ô "Mức tạ" có giá trị "60", có suffix "kg". Hiện "Đã ghi 0/4 hiệp". `createSet` chưa được gọi. (b) có "Hiệp 1" … "Hiệp 3", không có "Hiệp 4"; trong "Hiệp 1" cột mục tiêu là "—". (c) trong "Hiệp 1" có "8 × 62,5 kg" và nút "Xoá hiệp 1"; có nút "Xác nhận hiệp 2", không có "Xác nhận hiệp 1"; "Đã ghi 1/4 hiệp". (d) suffix "lb", ô "Mức tạ" có giá trị "132,3", trong "Hiệp 1" có "8 × 132,3 lb" |
| FEWO-19 | Đang tập: xác nhận hiệp | Như FEWO-18 (a). `createSet` trả promise tự điều khiển. (a) bấm "Xác nhận hiệp 1" 2 lần khi còn chờ, rồi resolve. (b) đổi "Số rep" thành `"7"`, "Mức tạ" thành `"62,5"`; rồi một lần khác xoá trống "Mức tạ". (c) me other: "Mức tạ" = `"135"`. (d) session có `se-3` (PLANK, `sets []`), store `targets["se-3"] = {target_sets 3, target_reps_min null, target_reps_max null, target_duration_seconds 30, target_weight_kg null, rest_seconds 60}`; chọn Chip "Plank". (e) "Số rep" = `"0"`, `"abc"`; "Mức tạ" = `"1001"`; plank "Số giây" = `"0"`. (f) `createSet` reject 409 `session_not_in_progress`; 422 `validation_error` (`message "Dữ liệu gửi lên không hợp lệ"`); lỗi mạng | (a) `createSet` được gọi đúng 1 lần với `("ws-cur", "se-1", {set_type:"working", reps:8, weight_kg:60, source:"manual"})`; sau khi resolve, `invalidateQueries` được gọi với `["workout-sessions","ws-cur"]`. (b) body `{set_type:"working", reps:7, weight_kg:62.5, source:"manual"}`; khi trống thì body không có key `weight_kg`. (c) `weight_kg: 61.23`. (d) có ô "Số giây" giá trị "30", không có ô "Số rep"; body `{set_type:"working", duration_seconds:30, source:"manual"}`. (e) hiện lần lượt "Số rep phải là số nguyên từ 1 đến 1000" (2 ca), "Mức tạ phải từ 0 đến 1000 kg", "Số giây phải là số nguyên từ 1 đến 86400"; `createSet` không được gọi. (f) hiện lần lượt "Buổi tập đã kết thúc, không ghi thêm được", "Dữ liệu gửi lên không hợp lệ", "Không kết nối được máy chủ"; mọi ca `restEndsAt` vẫn là `null` |
| FEWO-20 | Đang tập: đồng hồ nghỉ lưu thời điểm kết thúc | Fake timers tại `NOW`. Như FEWO-18 (a). `getSession("ws-cur")` lần đầu trả ws-cur, các lần sau trả ws-cur có `se-1.sets = [{id 101, set_no 1, reps 8, weight_kg 60}]`. `createSet` resolve. (a) bấm "Xác nhận hiệp 1"; `advanceTimersByTime(60000)`; bấm "+20s"; unmount rồi render lại màn; `advanceTimersByTime(110000)`. (b) như (a) đến khi đồng hồ hiện, rồi bấm "Bỏ qua". (c) store không có target của `se-1`; xác nhận hiệp 1 | (a) sau khi resolve: hiện "NGHỈ", "02:30", "TIẾP THEO 1/2: Đẩy ngực với tạ đòn – hiệp 2"; `restEndsAt == NOW.getTime() + 150000`. Sau 60 giây hiện "01:30". Sau "+20s" hiện "01:50", `restEndsAt == NOW.getTime() + 170000`. Render lại vẫn hiện "01:50". Sau 110 giây không còn "NGHỈ", có nút "Xác nhận hiệp 2", `restEndsAt` là `null`. (b) sau khi bấm, có "Xác nhận hiệp 2", `restEndsAt` là `null`. (c) không hiện "NGHỈ"; `restEndsAt` là `null` |
| FEWO-21 | Đang tập: xoá hiệp, thêm hiệp | Như FEWO-18 (c). Store có `restEndsAt = NOW.getTime() + 999_000_000` đã bị `clearRest` trước khi render (bằng `null`), `readyEndsAt null`. (a) bấm "Xoá hiệp 1"; `deleteSet` resolve. (b) `deleteSet` reject 409 `session_not_in_progress`. (c) bấm "Thêm hiệp" | (a) `deleteSet` được gọi đúng 1 lần với `("ws-cur", "se-1", 101)`; `invalidateQueries` được gọi với `["workout-sessions","ws-cur"]`; `targets` của store không đổi (vẫn có `se-1`, `se-2`); `startSession`, `finishSession` không được gọi. (b) hiện "Buổi tập đã kết thúc, không ghi thêm được". (c) có `getByLabelText("Hiệp 5")` và "Đã ghi 1/5 hiệp" |
| FEWO-22 | Đang tập: kết thúc buổi | Store `{sessionId "ws-cur", targets TARGETS}`; `finishSession` resolve ws-done. (a) `se-1` có 1 hiệp đã ghi; bấm "Kết thúc buổi tập", bấm "Tập tiếp", rồi bấm lại "Kết thúc buổi tập" và "Kết thúc". (b) `se-1` có 4 hiệp, `se-2` có 3 hiệp; bấm "Kết thúc buổi tập". (c) chưa ghi hiệp nào; bấm "Kết thúc buổi tập", rồi "Huỷ buổi tập". (d) như (a) nhưng `finishSession` reject 409 `session_not_in_progress`; rồi reject lỗi mạng | (a) hiện "Còn 6 hiệp chưa ghi. Kết thúc và lưu phần đã tập?"; sau "Tập tiếp" thì câu này biến mất và `finishSession` chưa được gọi. Sau "Kết thúc": `finishSession("ws-cur", {status:"completed"})` đúng 1 lần; `useActiveWorkout.getState().sessionId` là `null`; `invalidateQueries` được gọi với `["workout-sessions"]` và `["scheduled-workouts"]`; `router.replace("/workout/summary/ws-cur")`. (b) không hiện câu xác nhận; `finishSession` được gọi ngay với `{status:"completed"}`. (c) hiện "Bạn chưa ghi hiệp nào. Huỷ buổi tập này?"; `finishSession("ws-cur", {status:"abandoned"})`; `router.replace("/")`. (d) 409: `invalidateQueries` được gọi với `["workout-sessions","ws-cur"]`; lỗi mạng: hiện "Không kết nối được máy chủ" và `router.replace` không được gọi |
| FEWO-23 | Tổng kết và dự đoán phục hồi (`WorkoutSummaryScreen`) | `NOW_Z`; params `{id:"ws-cur"}`; `getSession` trả ws-done. `predictRecovery` resolve `{session_id "ws-cur", model_version "recovery-v1", predictions [{muscle_name "Ngực", recovered_at "2026-11-28T15:00:00Z", …}, {muscle_name "Tay sau", recovered_at "2026-11-27T15:00:00Z"}, {muscle_name "Vai trước", recovered_at "2026-11-27T09:00:00Z"}]}`. (a) me demo; render lại component (rerender) một lần. (b) me other. Bấm "Về trang chủ" | (a) hiện "Hoàn thành!", "Push – Ngực/Vai/Tay sau", "52 phút", "1.440 kg", "3 hiệp", "24 rep"; `queryByText(/250/)` là `null`. `predictRecovery` được gọi **đúng 1 lần** với `"ws-cur"`. Sau khi resolve: hiện "Phục hồi cơ", "Ngực: hồi phục sau khoảng 60 giờ", "Tay sau: hồi phục sau khoảng 36 giờ", "Vai trước: hồi phục sau khoảng 30 giờ"; `invalidateQueries` được gọi với `["recovery"]`. (b) hiện "3.174,7 lb", không có "1.440 kg". "Về trang chủ" gọi `router.replace("/")` |
| FEWO-24 | Tổng kết: lỗi và trạng thái | params `{id:"ws-cur"}`, me demo. (a) `getSession` không bao giờ resolve; reject 404 `workout_session_not_found`. (b) ws-done; `predictRecovery` lần 1 reject 503 `service_unavailable`, lần 2 resolve như FEWO-23; bấm "Thử lại". (c) ws-done; `predictRecovery` resolve `{session_id "ws-cur", model_version null, predictions []}`. (d) `getSession` trả ws-done có `status "abandoned"`. (e) `getSession` trả ws-cur (`in_progress`) | (a) có `getByLabelText("Đang tải...")`; 404 hiện "Không tìm thấy buổi tập". (b) hiện "Chưa cập nhật được trạng thái phục hồi" và "Thử lại"; trước khi bấm, `invalidateQueries` chưa được gọi với `["recovery"]`; sau khi bấm thì `predictRecovery` được gọi 2 lần và hiện "Ngực: hồi phục sau khoảng 60 giờ". (c) hiện "Buổi tập chưa có hiệp tính tải phục hồi". (d) hiện "Buổi tập đã huỷ"; `predictRecovery` không được gọi. (e) `router.replace("/workout/session/ws-cur")`; `predictRecovery` không được gọi |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Endpoint**: chỉ gọi route trong `modules.json` của module (`/plan-templates`, `/workout-plans`, `/scheduled-workouts`, `/workout-sessions`, `/recovery`), cộng `GET /auth/me` qua `useMe` và `GET /exercises/{id}/alternatives` (`frontend-standards.md` §8.3, dòng chi tiết giáo án). Mọi route đều có trong `backend/app/api/v1/endpoints/` (`workout_routine.py`, `workout_sessions.py`, `catalog.py`).
   - KHÔNG gọi `/dashboard`: "Mục tiêu tuần" lấy từ `/scheduled-workouts`, buổi dở lấy từ `/workout-sessions?status=in_progress` (cần `id`, mà `/dashboard` chỉ trả boolean `has_session_in_progress`).
   - KHÔNG gọi `/exercises/{id}`, `/media`, vì đó là phần của `fe-exercise-wiki` (Q6).
2. **Mã lỗi** chỉ dùng mã đã đăng ký ở `Claude_api_respone.md` §10, §10.3: `permission_denied`, `validation_error`, `service_unavailable`, `workout_session_not_found`, `exercise_not_found`, `session_already_in_progress`, `session_not_in_progress`. `network_error` là hằng nội bộ `NETWORK_ERROR`.
   - Cảnh báo phục hồi nhận biết bằng `error.code = "validation_error"` cộng `details[].code = "muscle_not_recovered"`. Đây đúng là hợp đồng backend đang trả (spec `workout-routine` §6 ý 6, WRT-12). `details[].code` không phải `error.code` nên không cần đăng ký ở §10. Nếu backend đổi theo Q3 của `workout-routine` thì phải chạy lại module này.
3. **Quyền** (doc 04 §7 ý 7; `01_rbac.sql`): `/workout-plans`, `/scheduled-workouts`, `/recovery`, `/workout-sessions` cần `workout:manage_own`; `/plan-templates` cần `plan_template:read`; bài thay thế cần `exercise:read`. Thiếu quyền thì ẩn chức năng và không gọi API. `content_editor` không có `workout:manage_own`.
4. **Chi tiết giáo án** đọc từ `GET /workout-plans?limit=100` (giáo án đã kèm buổi và bài), vì backend chưa có `GET /workout-plans/{id}` (spec `workout-routine` Q1). Giáo án mẫu chỉ có bản tóm tắt (`PlanTemplateSummaryResponse`), nên chỉ nhân bản được, chưa xem bài trước được (Q2).
5. **Bắt đầu buổi từ giáo án**: `POST /workout-sessions { name }`, rồi thêm từng bài **tuần tự** để `order_no` của server khớp thứ tự giáo án.
   - `added_via = 'manual'`, vì `AddSessionExerciseRequest` chỉ nhận `manual | wiki | equipment_scan` (`schemas/workout.py`) (Q1).
   - Bài đổi giữa chừng ghi `notes: "Thay cho {bài gốc}"`, theo `AGENT_RESOURCES.md` §3.1 ("ghi lại bài gốc và bài thay").
   - Không sửa giáo án.
6. **Mục tiêu, đồng hồ sẵn sàng và đồng hồ nghỉ** nằm trong store zustand `useActiveWorkout`, chỉ trong bộ nhớ.
   - Đồng hồ lưu **thời điểm kết thúc** và tính lại thời gian còn lại mỗi giây (`AGENT_RESOURCES.md` §3.1). Vì vậy app chạy nền hoặc đổi màn vẫn đúng giờ.
   - Tắt hẳn app thì mất mục tiêu và đồng hồ. "Quay lại buổi dở" vẫn chạy nhờ server (`GET /workout-sessions?status=in_progress`), cột "Mục tiêu" khi đó hiện "—" (Q4). Không thêm thư viện lưu trữ.
7. **Số liệu tập luyện mặc định** (`AGENT_RESOURCES.md` §0 ý 3, §2):
   - Mục tiêu lấy nguyên từ giáo án (seed `05_plan_templates.sql`);
   - Bài không có mục tiêu hiện `DEFAULT_SET_COUNT = 3` hàng, theo ACSM 2026 "2–3 set/bài", và không điền sẵn rep;
   - Không có `rest_seconds` thì không tự bật đồng hồ nghỉ, vì §2 không có số mặc định (Q5);
   - `READY_SECONDS = 10` là hằng số giao diện, không phải số liệu tập luyện.
   - "Lần trước" lấy từ `PREVIOUS_LOOKBACK = 5` buổi `completed` gần nhất (Q3).
8. **Đơn vị** theo `fe-auth` §6 ý 10: API dùng kg; hiển thị và nhập theo `unit_system` (`null` coi như metric). Mức tạ gửi đi làm tròn 2 chữ số. Giới hạn theo `CreateExerciseSetRequest`: `reps` 0–1000 (client yêu cầu ≥ 1), `weight_kg` 0–1000, `duration_seconds` 0–86400 (client yêu cầu ≥ 1). Số theo vi-VN, ngày `dd/mm/yyyy`.
9. **Muscle map**: dùng slug của bản `react-native-body-highlighter` 3.2 đang cài (`dist/index.d.ts`: `deltoids` chung cho cả vai, không có `front-deltoids`/`back-deltoids` như danh sách cũ ở `AGENT_RESOURCES.md` §3.3).
   - 18 `heatmap_region_key` (`02_reference.sql`) map về 15 slug theo `HEATMAP_SLUGS`. Nhiều nhóm chung một slug thì lấy trạng thái nặng nhất.
   - Màu: `flame` (cần nghỉ, đỏ), `badgeYellow` (đang hồi phục), `primary` (sẵn sàng, xanh). Chỉ dùng token có sẵn, không viết mã màu (Q9).
10. **Dự đoán phục hồi** (Mô tả dự án bước 3): backend chưa tự chạy khi kết thúc buổi (`workout-routine` Q6), nên màn tổng kết gọi `POST …/predict-recovery` một lần. Lỗi không chặn tổng kết. Thời gian còn lại hiện bằng số giờ (`hoursUntil`), để không phụ thuộc múi giờ máy.
11. **Lịch "đã hoàn thành"** suy ra từ `is_completed` của `/scheduled-workouts` (doc 05 §2.3). Buổi tập bắt đầu từ app chưa gắn được vào lịch (Q1), nên dấu tick trên `WeekStrip` chỉ có với lịch đã gắn buổi tập.
12. **Không kcal**: tổng kết không hiện `est_calories_kcal`, nhất quán với `fe-dashboard` (README ảnh 11, `frontend-standards.md` §8.3).
13. **Route màn phụ** nằm dưới `src/app/workout/`, cùng cách làm với `account/` của `fe-auth`. Trang chủ giữ route `(tabs)/index.tsx`. Giữ export `HealthCard` để `__tests__/home-screen.test.tsx` không vỡ.
14. **Component chung mới**: chỉ `MuscleHeatmap` (`frontend-standards.md` §8.2 giao cho `fe-workout`). Với `components/common/index.ts`, chỉ thêm dòng export.
15. **Dùng lại, không viết lại**: `useMe`, `formatNumber`, `formatDate`, `parseDateVi`, `parseDecimalVi`, `kgToLb`, `lbToKg`, `formatWeight`, `formatClock`, `buildWeek`, `startOfWeek`, `screenErrorMessage`, `Page<T>`, các component §8.2. Không thêm thư viện, không sửa file core. Thấy bắt buộc phải sửa core thì dừng lại và báo.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** `CreateWorkoutSessionRequest` chỉ có `name`, `notes`, nên buổi tập bắt đầu từ lịch hoặc giáo án không gắn được với `scheduled_workouts` (`is_completed` luôn `false` với buổi tập từ app). `AddSessionExerciseRequest.added_via` cũng không nhận `plan`. Đề xuất backend thêm `scheduled_workout_id?` và `plan_day_id?` vào `POST /workout-sessions`, và cho phép `added_via = 'plan'`. Sau đó chạy lại module này để gửi các field đó.
- **Q2.** Câu hỏi mở: cần đăng ký mã `workout_plan_not_found` ở §10 (đề xuất status 404) cho `GET /api/v1/workout-plans/{id}` (trùng Q1 của `workout-routine`). Có cần thêm endpoint xem buổi và bài của giáo án mẫu (vd `GET /plan-templates/{id}`, mã `plan_template_not_found` 404) để người dùng xem trước khi nhân bản không?
- **Q3.** "Lần trước" đang phải gọi `GET /workout-sessions?status=completed&limit=5` rồi `GET /workout-sessions/{id}` cho từng buổi (6 request), và chỉ tìm trong 5 buổi gần nhất. Đề xuất backend thêm tham số `exercise_id` cho `GET /workout-sessions`, hoặc thêm endpoint "hiệp gần nhất của bài tập". Nhóm có đồng ý `PREVIOUS_LOOKBACK = 5` cho vòng này không?
- **Q4.** Giữ mục tiêu và đồng hồ nghỉ khi app bị tắt hẳn cần lưu cục bộ, ví dụ `@react-native-async-storage/async-storage` (thư viện mới). Nhóm có duyệt để chạy lại module với `allow_new_dependencies: yes` không?
- **Q5.** Thời gian nghỉ mặc định khi giáo án không có `rest_seconds` (`AGENT_RESOURCES.md` §2 không có số này): nhóm chốt giá trị và nguồn trích dẫn giúp. Thời gian đếm ngược màn sẵn sàng 10 giây có đúng ý không?
- **Q6.** `ExerciseRefSchema` (bài trong giáo án và buổi tập) không có `thumbnail_media_id`, nên danh sách bài chỉ hiện khối dự phòng. Đề xuất backend thêm `thumbnail_media_id` vào `ExerciseRefSchema`, và dùng chung `useMediaUrl` của `fe-exercise-wiki` sau khi module đó merge. Ảnh cần Bearer ở chế độ local (Q1 của `fe-exercise-wiki`).
- **Q7.** Nút "AI đếm rep và chỉnh tư thế" trên từng hiệp (§8.3) cần route của `fe-ai-trainer`, hiện chưa có. Khi có route, thêm nút điều hướng kèm `session_exercise_id`.
- **Q8.** Trang chủ ở §8.3 còn có `SearchBar`, chip "Cơ thể tập trung" (cần `/exercises`) và banner "Tạo giáo án của riêng bạn" (màn soạn giáo án tự do qua `POST /workout-plans` chế độ tự soạn). Các phần này để vòng sau, hay giao cho `fe-exercise-wiki`?
- **Q9.** Có cần token màu xanh lá cho trạng thái "Sẵn sàng" trong `theme.ts` (file core của `fe-core`) không? Hiện dùng `primary`. Nhãn trạng thái đang là "Cần nghỉ / Đang hồi phục / Sẵn sàng" (theo Mô tả dự án), còn `fe-dashboard` dùng "Mệt mỏi". Thống nhất một bộ nhãn nào?
- **Q10.** Chuỗi ngày tập trên `ScreenHeader` (ảnh 01) cần dữ liệu backend chưa có (trùng Q1 của `fe-dashboard`).
- **Q11.** Sửa, bỏ qua hoặc huỷ lịch đã xếp cần `PATCH /scheduled-workouts/{id}`. Câu hỏi mở: cần đăng ký mã `scheduled_workout_not_found` ở §10 (đề xuất status 404), trùng Q2 của `workout-routine`.
