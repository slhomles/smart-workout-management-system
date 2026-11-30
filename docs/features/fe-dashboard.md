---
module: fe-dashboard
branch: feat/add-report-dashboard-screens
commit_scope: fe-dashboard
owner: member3
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE Báo cáo – chỉ số cơ thể, biểu đồ cân nặng, BMI, phục hồi, báo cáo tuần

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module dựng tab **Báo cáo** của app React Native (Expo), phục vụ **chức năng số 3** của đề tài ("Dashboard thống kê kế hoạch tập, Body & Weight Tracking"). Bám theo kịch bản trong "Mô tả dự án":
- Bước 1, Truy cập: tải tổng quan trong ngày và tiến độ tuần.
- Bước 2, Cập nhật chỉ số: ghi cân nặng và % mỡ. Server tính lại BMI/BMR/TDEE, app vẽ thêm điểm mới lên biểu đồ đường.
- Bước 4, Xem phân tích: xem biểu đồ theo "Tháng" hoặc "3 Tháng", cảnh báo khi chững cân (plateau).
- Bước 5, Lưu báo cáo: "Xuất báo cáo tuần".
- Bước 3 (Food control, calo nạp vào) nằm ngoài phạm vi vì backend không có (mục 3).

Người dùng làm được các việc sau:
- Xem `StatCard` hôm nay: số buổi, tổng khối lượng, số phút. **Không hiện kcal.**
- Xem "Lịch sử" tuần này gồm `WeekStrip`, số buổi đã tập và tỉ lệ tuân thủ lịch.
- Xem "Cân nặng": cân nặng hiện tại, nặng nhất, nhẹ nhất, biểu đồ `LineChartCard` (Tháng / 3 Tháng), cảnh báo chững cân, nút "Ghi lại".
- Xem "BMI": chỉ số BMI, phân loại, `BmiScale`, BMR, TDEE, % mỡ, chiều cao kèm nút sửa.
- Xem "Phục hồi": các nhóm cơ chưa hồi phục.
- Xuất báo cáo tuần và xem danh sách báo cáo đã xuất.

Hiện trạng code (đã merge `fe-core`, `fe-auth`; backend `body-dashboard`, `reports`, `workout-routine` đã có endpoint):
- `src/screens/dashboard/ReportScreen.tsx` mới là màn **giữ chỗ**, route `src/app/(tabs)/report.tsx` đã có (`/report`).
- Đã có sẵn và dùng lại (KHÔNG viết lại):
  - core, chỉ dùng, KHÔNG sửa: `src/services/api/client.ts` (`api`), `src/services/api/errors.ts` (`getErrorCode`, `getFieldErrors`, `getErrorMessage`, `NETWORK_ERROR`), `src/styles/theme.ts`;
  - hook và kiểu: `src/hooks/auth/useMe.ts` (`useMe`, `ME_QUERY_KEY = ['auth','me']`), `src/types/page.ts` (`Page<T>`), `src/types/auth.ts` (`UnitSystem`, `Me`), `src/types/profile.ts` (`UserGoal`);
  - tiện ích: `src/utils/format.ts` (`formatNumber`, `formatDate`, `parseDecimalVi`), `src/utils/units.ts` (`kgToLb`, `lbToKg`, `formatWeight`);
  - xử lý lỗi form: `src/screens/auth/form-errors.ts` (`toFormErrors`), `src/screens/profile/screen-error.ts` (`screenErrorMessage`);
  - component chung `src/components/common/`: `Screen`, `ScreenHeader`, `SectionHeader`, `StatCard`, `WeekStrip` (`buildWeek`), `Chip`, `GradientButton`, `TextField`, `AppText`, `LoadingState`, `ErrorState`, `EmptyState`.
- **Chưa có** `LineChartCard`, `BmiScale` (module này dựng). `package.json` không có thư viện biểu đồ, nên vẽ bằng `react-native-svg` (đã có).

## 2. Phạm vi

### 2.1. Màn hình (theo `frontend-standards.md` §8.3, dòng "Báo cáo")

| Màn hình (file trong `src/screens/`) | Route (`src/app/`) | Ảnh mẫu (`docs/ui-refs/home-workout/`) | Endpoint backend (qua `api`, base `/api/v1`) và quyền |
|---|---|---|---|
| Tab Báo cáo `dashboard/ReportScreen.tsx` (thay màn giữ chỗ, có thể tách component con trong `dashboard/`) | `(tabs)/report.tsx` → `/report` (đã có) | `11-report-history-weight.jpg`, `12-report-weight-bmi.jpg` | `GET /auth/me` (đăng nhập); `GET /dashboard`, `GET /dashboard/weight-trend`, `GET /body/profile` (`body_metric:manage_own`); `GET /recovery/muscle-groups` (`workout:manage_own`); `POST /reports` (`report:export_own`) |
| Ghi cân nặng `dashboard/RecordWeightScreen.tsx` | `stats/record-weight.tsx` → `/stats/record-weight` | nút theo `08-plan-detail.jpg` | `GET /auth/me`; `POST /body/measurements` (`body_metric:manage_own`) |
| Chiều cao `dashboard/HeightScreen.tsx` | `stats/height.tsx` → `/stats/height` | `12-report-weight-bmi.jpg` (dòng chiều cao) | `GET /body/profile`, `PUT /body/profile` (`body_metric:manage_own`) |
| Báo cáo đã xuất `dashboard/ReportsScreen.tsx` | `stats/reports.tsx` → `/stats/reports` | thẻ danh sách theo `04-home-stretch-goals.jpg` | `GET /auth/me`; `GET /reports` (`report:export_own`) |

Route trong `src/app/` chỉ là file mỏng `export { default } from '@/screens/dashboard/...'` (`frontend-standards.md` §2). Thêm `src/app/stats/_layout.tsx` giống hệt `src/app/account/_layout.tsx`: Stack với `headerShown: false`, chuyển về `/login` khi `AUTH_REQUIRED && status === 'signedOut'`. Mỗi màn trong `stats/` có nút quay lại (`accessibilityLabel="Quay lại"`, gọi `router.back()`).

### 2.2. Luồng bắt buộc

- **Quyền** (doc 04 §7 ý 7): chỉ dựa vào `me.permissions` của `useMe()`, không suy luận từ tên role.
  - `useMe` đang tải thì tab Báo cáo hiện `LoadingState`. `useMe` lỗi thì hiện `ErrorState` với `getErrorMessage(err)` và nút "Thử lại" (gọi refetch `me`).
  - Thiếu `body_metric:manage_own`: hiện `EmptyState` "Bạn không có quyền xem báo cáo". KHÔNG gọi `getDashboard`, `getWeightTrend`, `getBodyProfile`, `listMuscleRecovery`.
  - Mục "Phục hồi" chỉ hiện và chỉ gọi `listMuscleRecovery` khi có `workout:manage_own`.
  - Nút "Xuất báo cáo tuần" và link "Báo cáo đã xuất" chỉ hiện khi có `report:export_own`.
- **Tab Báo cáo**, các mục theo thứ tự:
  1. `ScreenHeader` "Báo cáo". Không truyền `streakDays` (chờ Q1).
  2. "Hôm nay": `StatCard` từ `dashboard.today`.
     - Ba ô: "Buổi tập" = `sessions_completed`; khối lượng = `total_volume_kg` (metric: nhãn "Khối lượng (kg)", giá trị `formatNumber(kg, 0)`; imperial: nhãn "Khối lượng (lb)", giá trị `formatNumber(kgToLb(kg), 0)`); "Phút" = `formatNumber(duration_minutes, 0)`.
     - KHÔNG hiện `est_calories_burned_kcal`.
  3. "Lịch sử": `SectionHeader` "Lịch sử", có link "Báo cáo đã xuất" (khi có quyền) → `router.push('/stats/reports')`.
     - `WeekStrip` với `buildWeek(new Date(), [])`.
     - Dòng "Tuần này: {this_week.sessions_completed} buổi" và "Theo lịch: {completed_planned_count}/{planned_count} buổi".
     - Dòng "Tuân thủ {formatNumber(adherence_pct, 0)}%" chỉ hiện khi `adherence_pct` khác null.
  4. "Cân nặng": tiêu đề và nút "Ghi lại" → `router.push('/stats/record-weight')`.
     - `latest_metrics = null`: hiện `EmptyState` "Chưa có số đo cơ thể", không vẽ biểu đồ.
     - Có dữ liệu:
       - "Hiện tại" = `formatWeight(latest_metrics.weight_kg, unit)`.
       - "Nặng nhất" = `formatWeight` của max các `max_weight_kg` khác null trong `points`; "Nhẹ nhất" = `formatWeight` của min các `min_weight_kg` khác null. Chưa có trend thì hiện "—".
       - Hai `Chip` "Tháng" (`range=month`, mặc định) và "3 Tháng" (`range=3months`).
       - `LineChartCard` vẽ các điểm có `avg_weight_kg` khác null, nhãn trục X là `formatDayMonth(week_start)`, giá trị theo đơn vị hiển thị (imperial dùng `kgToLb`).
       - Trend đang tải hoặc lỗi thì hiện `LoadingState` hoặc `ErrorState` (nút "Thử lại") **bên trong thẻ**, các mục khác vẫn hiện.
     - `dashboard.is_plateau = true`: hiện cảnh báo (màu `flame`) "Cân nặng đang chững lại. Hãy xem lại chế độ ăn và cường độ tập."
  5. "BMI":
     - `latest_metrics?.bmi` khác null: số `formatNumber(bmi, 1)`, nhãn phân loại theo `bmiCategoryLabel`, và `BmiScale`. Ngược lại: hiện "Cần cân nặng và chiều cao để tính BMI", không có `BmiScale`.
     - Các dòng "BMR" và "TDEE" hiện `"{formatNumber(v, 0)} kcal"`; dòng "% mỡ" hiện `"{formatNumber(body_fat_pct, 1)}%"`. Giá trị null hoặc chưa có `latest_metrics` thì hiện "—".
     - Dòng "Chiều cao" lấy từ `GET /body/profile`: `"{formatNumber(height_cm, 1)} cm"`, null thì "Chưa có". Nút "Sửa chiều cao" → `router.push('/stats/height')`.
  6. "Phục hồi" (chỉ khi có `workout:manage_own`): gọi `listMuscleRecovery({ limit: 100 })`.
     - Chỉ liệt kê nhóm cơ có `recovery_status` khác `ready`: `muscle_name`, nhãn trạng thái, `"{recovery_pct}%"`.
     - Mọi nhóm cơ đều `ready`: hiện "Mọi nhóm cơ đã sẵn sàng tập". `data = []`: hiện "Chưa có dữ liệu phục hồi".
     - Lỗi: thông điệp lỗi kèm nút "Thử lại" ngay trong mục.
  7. `GradientButton` "Xuất báo cáo tuần" (khi có `report:export_own`).
- **4 trạng thái của tab**: dữ liệu chính là `GET /dashboard`.
  - Đang tải: `LoadingState`.
  - Lỗi: `ErrorState` với `screenErrorMessage(err)` và nút "Thử lại" (refetch). `permission_denied` hiện "Bạn không có quyền thực hiện thao tác này".
  - Rỗng: `latest_metrics = null` (newbie).
  - Có dữ liệu.
- **Xuất báo cáo tuần**: gọi `createReport({ report_type: 'weekly_summary', period_start: previousWeekStart(new Date()) })`, tức báo cáo cho tuần trước, tuần đã trọn vẹn (mục 6 ý 5).
  - Trong lúc chờ API, nút ở trạng thái `loading` để không gửi hai lần.
  - Thành công: `invalidateQueries({ queryKey: ['reports'] })` rồi `router.push('/stats/reports')`.
  - Lỗi: hiện thông điệp theo bảng 2.4, không điều hướng.
- **Ghi cân nặng**: hai ô "Cân nặng" (đơn vị kg/lb theo `unit_system`, `null` coi như metric) và "Tỷ lệ mỡ (%)" (không bắt buộc). Nút "Lưu".
  - Cân nặng: `parseDecimalVi`, imperial thì đổi bằng `lbToKg`, làm tròn 2 chữ số thập phân (`numeric(5,2)`), kiểm tra 20–400 kg.
  - % mỡ: làm tròn 1 chữ số (`numeric(4,1)`), kiểm tra 2–70. Ô trống thì KHÔNG gửi key `body_fat_pct`.
  - KHÔNG gửi `measured_at` (server mặc định là hiện tại).
  - Thành công: `invalidateQueries({ queryKey: ['dashboard'] })` rồi `router.back()`.
- **Chiều cao**: lấy `GET /body/profile`, điền sẵn ô "Chiều cao (cm)" (`formatNumber(height_cm, 1)`, null thì để trống). Nút "Lưu".
  - Kiểm tra 80–250 cm, làm tròn 1 chữ số (`numeric(5,1)`).
  - Gửi `PUT /body/profile` với **đủ** 5 field: `gender`, `date_of_birth`, `activity_level_id`, `experience_level_id` lấy nguyên từ profile, chỉ thay `height_cm`.
  - Thành công: invalidate `['body','profile']` và `['dashboard']`, rồi `router.back()`.
  - Màn có trạng thái tải và trạng thái lỗi (có "Thử lại") cho `GET /body/profile`.
- **Báo cáo đã xuất**: `useInfiniteQuery` (key `['reports','weekly_summary']`, `listReports({ report_type: 'weekly_summary', limit: 20, cursor })`, `getNextPageParam = p => p.pagination.has_more ? p.pagination.next_cursor : undefined`). `FlatList.onEndReached` gọi `fetchNextPage` khi `hasNextPage`.
  - Mỗi thẻ hiện:
    - "Tuần {formatDate(period_start)} – {formatDate(lastDayOfPeriod(period_end))}";
    - "{sessions_completed} buổi • {formatWeight(total_volume_kg, unit)} • {formatNumber(duration_minutes, 0)} phút";
    - "Tuân thủ {formatNumber(adherence_pct, 0)}%" khi khác null; "Cân nặng TB {formatWeight(avg_weight_kg, unit)}" khi khác null.
  - KHÔNG hiện `est_calories_burned_kcal`.

### 2.3. Service, kiểu, hook, hàm thuần (tên cố định để test mock thống nhất)

| Hàm | File | Gọi | Trả về |
|---|---|---|---|
| `getDashboard()` | `src/services/dashboard.ts` | `api.get('/dashboard')` | `Dashboard` |
| `getWeightTrend(range)` | `src/services/dashboard.ts` | `api.get('/dashboard/weight-trend', { params: { range } })` | `WeightTrend` |
| `getBodyProfile()` | `src/services/dashboard.ts` | `api.get('/body/profile')` | `BodyProfile` |
| `replaceBodyProfile(body)` | `src/services/dashboard.ts` | `api.put('/body/profile', body)` | `BodyProfile` |
| `createMeasurement(body)` | `src/services/dashboard.ts` | `api.post('/body/measurements', body)` | `BodyMeasurement` |
| `listMuscleRecovery(params)` | `src/services/dashboard.ts` | `api.get('/recovery/muscle-groups', { params })` | `Page<MuscleRecoveryStatus>` |
| `createReport(body)` | `src/services/dashboard.ts` | `api.post('/reports', body)` | `ReportExport` |
| `listReports(params)` | `src/services/dashboard.ts` | `api.get('/reports', { params })`; `params` gồm `report_type`, `limit`, `cursor` | `Page<ReportExport>` |

Mọi hàm trả `res.data`, không đọc `.data.data` (`Claude_api_respone.md` §1, §5).

Kiểu (`src/types/dashboard.ts`, snake_case, khớp `backend/app/schemas/dashboard.py`, `body.py`, `recovery.py`, `report.py`). UUID là `string`, ID danh mục (`activity_level_id`, `experience_level_id`, `muscle_group_id`) là `number`, ngày là chuỗi `yyyy-mm-dd`, thời điểm là chuỗi ISO:
- `TrendRange` = `'week' | 'month' | '3months'`.
- `LatestMetrics`: `measurement_id`, `measured_at`, `weight_kg`, `body_fat_pct`, `bmi`, `bmi_category` (string hoặc null), `bmr_kcal`, `tdee_kcal`.
- `Dashboard`:
  - `date`, `timezone`, `latest_metrics` (`LatestMetrics` hoặc null), `active_goal` (`UserGoal` hoặc null), `is_plateau`;
  - `today { sessions_completed, est_calories_burned_kcal, total_volume_kg, duration_minutes, has_session_in_progress }`;
  - `this_week { week_start, planned_count, completed_planned_count, skipped_count, adherence_pct, sessions_completed }`.
- `WeightTrendPoint`: `week_start`, `avg_weight_kg`, `min_weight_kg`, `max_weight_kg`, `avg_body_fat_pct`, `measurement_count`, `change_kg`, `is_plateau`, `sessions_completed`, `est_calories_burned_kcal`.
- `WeightTrend`: `range`, `from_date`, `to_date`, `points`, `is_plateau`.
- `Gender` = `'male' | 'female' | 'other' | 'unspecified'`.
- `BodyProfile`: `gender`, `date_of_birth`, `height_cm`, `activity_level_id`, `experience_level_id`, `updated_at`.
- `ReplaceBodyProfileRequest`: 5 field đầu của `BodyProfile` (không có `updated_at`).
- `CreateMeasurementRequest`: `weight_kg`, tuỳ chọn `body_fat_pct`.
- `BodyMeasurement`: `id`, `measured_at`, `weight_kg`, `body_fat_pct`, `muscle_mass_kg`, `source`, `note`, `circumferences`, `metrics`, `created_at`, `updated_at`.
- `RecoveryStatus` = `'fatigued' | 'recovering' | 'ready'`.
- `MuscleRecoveryStatus`: `muscle_group_id`, `muscle_code`, `muscle_name`, `heatmap_region_key`, `recovery_status`, `recovery_pct`, `remaining_hours`, `fatigue_score`, `last_trained_at`, `recovered_at`, `last_session_id`, `model_version`.
- `ReportType` = `'weekly_summary' | 'monthly_summary'`.
- `ReportSummary`: `sessions_completed`, `duration_minutes`, `total_volume_kg`, `est_calories_burned_kcal`, `completed_set_count`, `total_reps`, `planned_count`, `completed_planned_count`, `adherence_pct`, `avg_weight_kg`, `weight_change_kg`.
- `ReportExport`: `id`, `report_type`, `period_start`, `period_end`, `media_id`, `image_url`, `summary`, `created_at`.
- `CreateReportRequest`: `report_type`, `period_start`. `ListReportsParams`: `report_type?`, `limit?`, `cursor?`.

Hook (`src/hooks/dashboard/`), query key cố định:
- `useDashboard`: `['dashboard']`.
- `useWeightTrend(range)`: `['dashboard','weight-trend',range]`. Nằm dưới tiền tố `['dashboard']`, nên invalidate `['dashboard']` sẽ tải lại cả trend.
- `useBodyProfile`: `['body','profile']`.
- `useMuscleRecovery`: `['recovery','muscle-groups']`.
- `useWeeklyReports`: `['reports','weekly_summary']`.

Hàm thuần:
- `src/screens/dashboard/report-utils.ts`. Mọi hàm xử lý ngày bằng giờ địa phương hoặc bằng chuỗi, KHÔNG dùng `toISOString()` để lấy ngày, vì sẽ lệch ngày theo múi giờ.
  - `previousWeekStart(today: Date): string`: Thứ Hai của tuần trước tuần chứa `today` (tuần bắt đầu Thứ Hai), dạng `yyyy-mm-dd`.
  - `lastDayOfPeriod(periodEnd: string): string`: `period_end` là ngày không bao gồm, hàm trả ngày liền trước, dạng `yyyy-mm-dd`.
  - `formatDayMonth(isoDate: string): string`: `yyyy-mm-dd` → `dd/mm`; sai dạng thì giữ nguyên.
  - `bmiCategoryLabel(c)`: `underweight` → "Thiếu cân", `normal` → "Bình thường", `overweight` → "Thừa cân", `obese` → "Béo phì", null hoặc giá trị khác → "".
  - `recoveryStatusLabel(s)`: `fatigued` → "Mệt mỏi", `recovering` → "Đang hồi phục", `ready` → "Sẵn sàng".
- `src/components/common/BmiScale.tsx`: export `BMI_BOUNDS = [15, 16, 18.5, 23, 25, 30, 35]` và `bmiScalePosition(bmi: number): number`.
  - 6 dải bằng nhau. Trong dải `i` (từ `BMI_BOUNDS[i]` đến `BMI_BOUNDS[i+1]`) nội suy tuyến tính: `(i + (bmi − b_i)/(b_{i+1} − b_i)) / 6`.
  - `bmi ≤ 15` → 0; `bmi ≥ 35` → 1.
- `src/components/common/LineChartCard.tsx`: export `chartDomain(values: number[]): { min: number; max: number } | null`.
  - `[]` → `null`.
  - Mọi giá trị bằng nhau `v` → `{ min: v − 1, max: v + 1 }`.
  - Ngược lại `pad = (max − min) × 0,1`, trả `{ min: min − pad, max: max + pad }`.

Component dùng chung mới (`src/components/common/`, export thêm trong `index.ts`):
- `LineChartCard`, props `{ points: { label: string; value: number }[]; formatValue?: (v: number) => string; emptyText?: string }`.
  - Đường và lưới chấm vẽ bằng `react-native-svg`. Mỗi điểm là `Pressable` có `accessibilityRole="button"`, `accessibilityLabel` = `"{label}: {formatValue(value)}"`, cao/rộng vùng bấm ≥ 44.
  - Bong bóng giá trị (nền `tooltip`) có `accessibilityLabel="Giá trị đang chọn"` và chứa giá trị của điểm đang chọn. Mặc định chọn điểm cuối.
  - `points = []` thì hiện `emptyText` (mặc định "Chưa có dữ liệu cân nặng").
- `BmiScale`, props `{ bmi: number }`.
  - 6 dải màu và nhãn mốc dưới thanh: 7 nhãn `formatNumber(b, 1)` của `BMI_BOUNDS`.
  - Kim tam giác đặt theo `bmiScalePosition(bmi)`.
  - `accessibilityLabel` của khối là `"Thang BMI, giá trị {formatNumber(bmi, 1)}"`.

### 2.4. Nhãn và thông điệp (test khẳng định đúng các chuỗi này)

Nút và phần tử bấm được (`accessibilityLabel` = chữ trên nút): "Ghi lại", "Sửa chiều cao", "Xuất báo cáo tuần", "Báo cáo đã xuất", "Lưu", "Thử lại", "Quay lại"; Chip "Tháng", "3 Tháng".

Nhãn ô nhập: "Cân nặng" (đơn vị kg/lb hiện cạnh ô), "Tỷ lệ mỡ (%)", "Chiều cao (cm)".

Tiêu đề mục: "Hôm nay", "Lịch sử", "Cân nặng", "BMI", "Phục hồi". Nhãn dòng: "Hiện tại", "Nặng nhất", "Nhẹ nhất", "BMR", "TDEE", "% mỡ", "Chiều cao". Tiêu đề màn phụ: "Ghi cân nặng", "Chiều cao", "Báo cáo đã xuất".

| Ngữ cảnh | Điều kiện (rẽ nhánh theo `getErrorCode`, không so `message`) | Thông điệp |
|---|---|---|
| Tab Báo cáo | `me.permissions` thiếu `body_metric:manage_own` | Bạn không có quyền xem báo cáo |
| Mọi màn | `permission_denied` (403) | Bạn không có quyền thực hiện thao tác này |
| Xuất báo cáo | `report_already_exists` (409) | Báo cáo tuần trước đã được xuất |
| Ghi cân nặng | `measurement_already_exists` (409) | Đã có lần đo tại thời điểm này |
| Mọi form | `validation_error` (422) | `details[].message` dưới ô có `field` tương ứng (`weight_kg` → ô Cân nặng, `body_fat_pct` → ô Tỷ lệ mỡ, `height_cm` → ô Chiều cao). Field không có ô (vd `period_start`) thì hiện `getErrorMessage(err)` |
| Mọi màn | `network_error` và mã khác | `getErrorMessage(err)` (lỗi mạng: "Không kết nối được máy chủ") |
| Client | cân nặng không phải số, hoặc ngoài 20–400 kg sau quy đổi | Cân nặng phải từ 20 đến 400 kg |
| Client | % mỡ không phải số hoặc ngoài 2–70 | Tỷ lệ mỡ phải từ 2 đến 70% |
| Client | chiều cao không phải số hoặc ngoài 80–250 | Chiều cao phải từ 80 đến 250 cm |
| Cân nặng rỗng | `latest_metrics = null` | Chưa có số đo cơ thể |
| Biểu đồ rỗng | không có điểm `avg_weight_kg` khác null | Chưa có dữ liệu cân nặng |
| Chững cân | `dashboard.is_plateau = true` | Cân nặng đang chững lại. Hãy xem lại chế độ ăn và cường độ tập. |
| BMI | `bmi = null` hoặc chưa có số đo | Cần cân nặng và chiều cao để tính BMI |
| Phục hồi | mọi nhóm `ready` | Mọi nhóm cơ đã sẵn sàng tập |
| Phục hồi | `data = []` | Chưa có dữ liệu phục hồi |
| Báo cáo đã xuất | `data = []` | Chưa có báo cáo nào |

### 2.5. File được thêm/sửa

- Thêm:
  - `src/screens/dashboard/*` (màn hình, component riêng, `report-utils.ts`);
  - `src/services/dashboard.ts`, `src/types/dashboard.ts`, `src/hooks/dashboard/*`;
  - `src/components/common/LineChartCard.tsx`, `src/components/common/BmiScale.tsx`;
  - route `src/app/stats/_layout.tsx`, `record-weight.tsx`, `height.tsx`, `reports.tsx`;
  - test trong `__tests__/` (gợi ý `fe-dashboard-*.test.ts(x)`).
- Sửa:
  - `src/screens/dashboard/ReportScreen.tsx`;
  - `src/components/common/index.ts`: chỉ thêm dòng export `LineChartCard`, `chartDomain`, `BmiScale`, `bmiScalePosition`, `BMI_BOUNDS`;
  - `src/components/common/SectionHeader.tsx`: chỉ thêm `accessibilityLabel={moreLabel}` vào `Pressable` của link, không đổi props.

## 3. Ngoài phạm vi

- Food control, calo và macro nạp vào (bước 3 của chức năng 3): backend không có (`schemas/dashboard.py` ghi rõ). Không hiện calo tiêu hao (`est_calories_burned_kcal`) ở `StatCard` và thẻ báo cáo (`frontend-standards.md` §8.3, README ảnh 11).
- Đánh dấu ngày đã tập trên `WeekStrip` và chuỗi ngày (ngọn lửa, "Tốt nhất"): `/dashboard` chưa trả dữ liệu này (Q1). Module KHÔNG gọi `/workout-sessions`.
- Xem, lưu, chia sẻ ảnh PNG của báo cáo (`GET /reports/{id}/image` cần Bearer; lưu/chia sẻ cần thư viện mới) (Q2). Xuất báo cáo tháng (`monthly_summary`).
- Lối vào "Nhật ký ảnh" (`fe-progress-gallery` chưa có route) (Q3).
- `MuscleHeatmap` (do `fe-workout` dựng), lịch sử dự đoán `GET /recovery/predictions`.
- Danh sách, sửa, xoá lần đo (`GET/PATCH/DELETE /body/measurements...`), số đo vòng (`circumferences`), `muscle_mass_kg`, chọn `measured_at`.
- Sửa giới tính, ngày sinh, mức vận động trong hồ sơ thể chất. Mục tiêu (`/body/goals`) đã do `fe-auth` làm.
- Hiển thị/nhập chiều cao theo inch (Q5).
- Sửa file core, thêm thư viện (`package.json`, lockfile).
- Kiểm tra giao diện bằng ảnh: agent không nhìn thấy giao diện. Owner mở app trên điện thoại sau khi merge (`frontend-standards.md` §7).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/frontend-standards.md` (toàn bộ; đặc biệt §2, §3, §4, §6, §8.1–§8.3, §9).
- `docs/ui-refs/home-workout/README.md`. Mở ảnh `11-report-history-weight.jpg`, `12-report-weight-bmi.jpg`, `08-plan-detail.jpg` (`GradientButton`), `04-home-stretch-goals.jpg` (thẻ danh sách).
- `AGENT_RESOURCES.md` §0, §3. Module này không hiển thị dữ liệu bài tập, và KHÔNG bịa số liệu tập luyện.
- `docs/architecture/Claude_api_respone.md` §1, §3, §5, §10, §10.2. `docs/architecture/04-auth-strategy.md` §7 (ý 7: ẩn/hiện theo `permissions`).
- `docs/features/fe-auth.md` §2.3, §2.4, §6 (quy ước đơn vị, `useMe`, xử lý lỗi form, mẫu test).
- Schema backend thật:
  - `backend/app/schemas/dashboard.py`, `body.py`, `recovery.py`, `report.py`;
  - `backend/app/api/v1/endpoints/dashboard.py`, `body.py`, `reports.py`, `workout_routine.py` (`recovery_router`).
- `database/postgresql/views/01_body.sql` (BMI làm tròn 1 chữ số, phân loại châu Á 18,5 / 23 / 25; BMR/TDEE làm tròn số nguyên). `database/postgresql/schemas/05_body.sql` (giới hạn CHECK, kiểu `numeric`).
- Code: `src/components/common/*`, `src/hooks/auth/useMe.ts`, `src/utils/format.ts`, `src/utils/units.ts`, `src/screens/auth/form-errors.ts`, `src/screens/profile/screen-error.ts`, `src/app/account/_layout.tsx`, `jest.setup.ts`, `__tests__/fe-auth-goals.test.tsx`, `__tests__/fe-auth-services.test.ts` (mẫu mock service + QueryClient).
- Dữ liệu giả theo seed:
  - `docs/database/test-dataset.md` §2 (persona demo, other, plateau, newbie, unspecified, editor);
  - `database/postgresql/seeds/92_test_body.sql`, `95_test_media_reports.sql`, `01_rbac.sql` (role `user` có `body_metric:manage_own`, `report:export_own`, `workout:manage_own`; `content_editor` không có).

**Giao diện** (agent mở ảnh để đối chiếu; không viết TC kiểu "giống ảnh"):
- `ScreenHeader` "Báo cáo" (tự viết hoa theo `display`), nền `background`. Mỗi mục là thẻ `surface` bo `card`, lề màn 16, giữa các mục 32.
- `StatCard` 3 cột như ảnh 11. Icon Ionicons gợi ý: `medal`, `barbell`, `time`. Không có ô kcal.
- "Lịch sử": `SectionHeader` có link màu `link` bên phải; `WeekStrip` trong thẻ; các dòng tuần này/theo lịch/tuân thủ variant `meta`, kẻ `divider` như ảnh 11.
- "Cân nặng":
  - tiêu đề `title` và nút "Ghi lại" nhỏ nền `primary` (ảnh 11);
  - "Hiện tại" số lớn (`number`), "Nặng nhất/Nhẹ nhất" bên phải;
  - `LineChartCard` có lưới chấm `divider`, điểm vòng `primary`, bong bóng nền `tooltip` chữ `onPrimary` (ảnh 12).
  - Chip "Tháng"/"3 Tháng" dùng `Chip` (biến thể `solid` khi đang chọn, như ảnh 07).
- "BMI" (ảnh 12):
  - số BMI lớn, chấm màu và nhãn phân loại bên phải;
  - `BmiScale` 6 dải. Màu lấy từ token theo thứ tự `heroGradient[1]`, `primary`, `primaryGradient[0]`, `badgeYellow`, `accentOrange`, `flame`;
  - kim tam giác màu `text`; dòng chiều cao có icon bút chì là nút "Sửa chiều cao".
- Cảnh báo chững cân dùng màu `flame`. Có chế độ tối qua `useTheme()`. Phần tử bấm được cao ≥ 44 pt. Không dùng logo, ảnh hay quảng cáo của app mẫu.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test jest có ID ở đầu tên (`it('FEDASH-01 …')`) và mọi test đó pass.

Quy ước chung:
- Không gọi backend thật.
  - Test màn hình dùng `jest.mock('@/services/dashboard')` và `jest.mock('@/services/auth')` (`getMe`).
  - Riêng FEDASH-03 kiểm tầng service bằng `jest.spyOn(api, 'get' | 'post' | 'put')` (`api` từ `@/services/api/client`).
- `jest.mock('expo-router', ...)` cung cấp `router.push`, `router.replace`, `router.back` (`jest.fn`), `useLocalSearchParams` (mặc định `{}`), `Redirect`.
- Mỗi test bọc trong `QueryClientProvider` với `new QueryClient({ defaultOptions: { queries: { retry: false } } })`, đặt `useSession.setState({ status: 'signedIn', user: … })`.
- Nếu `react-native-svg` gây lỗi trong jest thì mock nó **trong file test**. `jest.setup.ts` là file core, không sửa.
- Lỗi API giả là `AxiosError` có `response = { status, data: { error: { code, message, details, request_id } } }`. Lỗi mạng là `AxiosError` không có `response`.
- Bấm qua `getByLabelText(<nhãn>)` hoặc `getByRole('button', { name })`.
- Dữ liệu giả (theo seed, giá trị chỉ số tính theo `views/01_body.sql`):
  - **me demo**: `id "5eed0000-0000-4000-8000-000000000003"`, `display_name "An"`, `unit_system "metric"`, `permissions` có `body_metric:manage_own`, `report:export_own`, `workout:manage_own`.
  - **me other**: như demo nhưng `display_name "Phương"`, `unit_system "imperial"`.
  - **me editor**: `roles ["content_editor"]`, `permissions ["exercise:read","exercise:manage","media:upload"]`.
  - **dashboard demo**:
    - `date "2026-11-29"`, `timezone "Asia/Ho_Chi_Minh"`, `active_goal null`, `is_plateau false`;
    - `latest_metrics { measurement_id "m-1", measured_at "2026-11-29T00:00:00Z", weight_kg 70, body_fat_pct 18.4, bmi 23.7, bmi_category "overweight", bmr_kcal 1665, tdee_kcal 2581 }`;
    - `today { sessions_completed 1, est_calories_burned_kcal 320, total_volume_kg 4250, duration_minutes 62.4, has_session_in_progress false }`;
    - `this_week { week_start "2026-11-23", planned_count 3, completed_planned_count 2, skipped_count 1, adherence_pct 66.67, sessions_completed 3 }`.
  - **dashboard newbie**: `latest_metrics null`, `today` mọi số là 0, `this_week { week_start "2026-11-23", planned_count 0, completed_planned_count 0, skipped_count 0, adherence_pct null, sessions_completed 0 }`, `is_plateau false`.
  - **trend demo (month)**:
    - 5 điểm, `week_start` lần lượt `"2026-10-26"`, `"2026-11-02"`, `"2026-11-09"`, `"2026-11-16"`, `"2026-11-23"`;
    - `avg = min = max` lần lượt 71.5, 71.1, 70.6, 70.3, 70.0; `measurement_count 1`;
    - `is_plateau false`.
  - **profile demo**: `{ gender "male", date_of_birth "2003-05-10", height_cm 172, activity_level_id 3, experience_level_id 1, updated_at "2026-11-01T00:00:00Z" }`.
  - **profile newbie**: `{ gender "unspecified", date_of_birth null, height_cm null, activity_level_id null, experience_level_id null, updated_at null }`.
  - **recovery demo** (`has_more false`): `{ muscle_group_id 1, muscle_name "Ngực", recovery_status "fatigued", recovery_pct 2, … }`, `{ 5, "Tay sau", "recovering", 60, … }`, `{ 4, "Tay trước", "ready", 100, … }`.
  - **report r-1**: `period_start "2026-11-16"`, `period_end "2026-11-23"`, `image_url "/api/v1/reports/r-1/image"`, `summary { sessions_completed 3, duration_minutes 185.2, total_volume_kg 12450, est_calories_burned_kcal 900, completed_set_count 45, total_reps 380, planned_count 3, completed_planned_count 2, adherence_pct 66.67, avg_weight_kg 70.3, weight_change_kg -0.3 }`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FEDASH-01 | `src/screens/dashboard/report-utils.ts` | `previousWeekStart(new Date(2026,10,29,9,0))` (Chủ nhật), `(new Date(2026,10,30,0,5))` (Thứ Hai), `(new Date(2027,0,1,12,0))`, `(new Date(2026,10,23,0,30))`. `lastDayOfPeriod("2026-11-23")`, `("2027-01-01")`, `("2028-03-01")`, `("2027-03-01")`. `formatDayMonth("2026-11-02")`, `("abc")`. `bmiCategoryLabel` với `"underweight"`, `"normal"`, `"overweight"`, `"obese"`, `null`. `recoveryStatusLabel` với `"fatigued"`, `"recovering"`, `"ready"` | Lần lượt: `"2026-11-16"`, `"2026-11-23"`, `"2026-12-21"`, `"2026-11-16"`; `"2026-11-22"`, `"2026-12-31"`, `"2028-02-29"`, `"2027-02-28"`; `"02/11"`, `"abc"`; `"Thiếu cân"`, `"Bình thường"`, `"Thừa cân"`, `"Béo phì"`, `""`; `"Mệt mỏi"`, `"Đang hồi phục"`, `"Sẵn sàng"` |
| FEDASH-02 | `bmiScalePosition`, `chartDomain` | `bmiScalePosition` với 10, 15, 16, 18.5, 23, 23.7, 25, 30, 35, 42. `chartDomain([72.4, 70])`, `chartDomain([60])`, `chartDomain([])` | `0`, `0`, `toBeCloseTo(1/6)`, `toBeCloseTo(2/6)`, `0.5`, `toBeCloseTo(0.5583, 4)`, `toBeCloseTo(4/6)`, `toBeCloseTo(5/6)`, `1`, `1`. `chartDomain`: `min` `toBeCloseTo(69.76)`, `max` `toBeCloseTo(72.64)`; `{ min: 59, max: 61 }`; `null` |
| FEDASH-03 | `src/services/dashboard.ts` | `jest.spyOn(api, "get"/"post"/"put")` trả `{ data: X }`; gọi lần lượt 8 hàm ở bảng 2.3: `getDashboard()`, `getWeightTrend("3months")`, `getBodyProfile()`, `replaceBodyProfile(profileDemoBody)`, `createMeasurement({ weight_kg: 70.5 })`, `listMuscleRecovery({ limit: 100 })`, `createReport({ report_type: "weekly_summary", period_start: "2026-11-16" })`, `listReports({ report_type: "weekly_summary", limit: 20, cursor: "c-2" })` | Gọi đúng lần lượt: `api.get("/dashboard")`; `api.get("/dashboard/weight-trend", { params: { range: "3months" } })`; `api.get("/body/profile")`; `api.put("/body/profile", profileDemoBody)`; `api.post("/body/measurements", { weight_kg: 70.5 })`; `api.get("/recovery/muscle-groups", { params: { limit: 100 } })`; `api.post("/reports", { report_type: "weekly_summary", period_start: "2026-11-16" })`; `api.get("/reports", { params: { report_type: "weekly_summary", limit: 20, cursor: "c-2" } })`. Mỗi hàm trả đúng `X` (không `.data.data`) |
| FEDASH-04 | Tab Báo cáo: tải và lỗi (`ReportScreen`) | (a) `getMe` không bao giờ resolve; (b) `getMe` trả demo, `getDashboard` không bao giờ resolve; (c) `getMe` trả demo; `getDashboard` lần 1 reject lỗi mạng, lần 2 trả dashboard demo; bấm "Thử lại"; (d) `getMe` lần 1 reject lỗi mạng, lần 2 trả demo; bấm "Thử lại" | (a), (b): có `getByLabelText("Đang tải...")`. (c): hiện "Không kết nối được máy chủ" và nút "Thử lại"; sau khi bấm thì hiện "Hôm nay" và "Buổi tập"; `getDashboard` được gọi 2 lần. (d): hiện "Không kết nối được máy chủ"; sau khi bấm thì `getMe` được gọi 2 lần và `getDashboard` được gọi |
| FEDASH-05 | Tab Báo cáo: `StatCard` và Lịch sử (metric) | `getMe` trả demo, `getDashboard` dashboard demo, `getWeightTrend` trend demo, `getBodyProfile` profile demo, `listMuscleRecovery` recovery demo | Hiện "Buổi tập", "Khối lượng (kg)" với giá trị "4.250", "Phút" với giá trị "62". `queryByText(/320/)` là `null` (không có calo tiêu hao). Hiện đủ "T2"…"CN" của `WeekStrip`, "Tuần này: 3 buổi", "Theo lịch: 2/3 buổi", "Tuân thủ 67%". Không có `accessibilityLabel` dạng "Chuỗi … ngày tập" |
| FEDASH-06 | Tab Báo cáo: đơn vị imperial | Như FEDASH-05 nhưng `getMe` trả other (`imperial`) | Hiện "Khối lượng (lb)" với giá trị "9.370"; "Hiện tại" là "154,3 lb"; "Nặng nhất" "157,6 lb". `queryByText("70 kg")` là `null` |
| FEDASH-07 | Tab Báo cáo: mục Cân nặng | Như FEDASH-05. Render lại với `getDashboard` trả dashboard demo có `is_plateau: true` | `getWeightTrend` được gọi với `"month"`. Hiện "Hiện tại"; "70 kg" xuất hiện 2 lần (hiện tại và nhẹ nhất); "Nặng nhất" kèm "71,5 kg". Có 5 điểm với `accessibilityLabel` "26/10: 71,5", "02/11: 71,1", "09/11: 70,6", "16/11: 70,3", "23/11: 70". Không có câu cảnh báo chững cân. Khi `is_plateau: true`: hiện "Cân nặng đang chững lại. Hãy xem lại chế độ ăn và cường độ tập." |
| FEDASH-08 | Tab Báo cáo: đổi khoảng thời gian, lỗi và rỗng của biểu đồ | Dữ liệu như FEDASH-05. (a) Bấm Chip "3 Tháng". (b) `getWeightTrend` lần 1 reject lỗi mạng, lần 2 trả trend demo; bấm "Thử lại" trong thẻ. (c) `getWeightTrend` trả 5 điểm đều có `avg_weight_kg/min_weight_kg/max_weight_kg = null` | Ban đầu Chip "Tháng" có `accessibilityState.selected = true`. (a) `getWeightTrend` được gọi với `"3months"`; Chip "3 Tháng" có `selected = true`. (b) hiện "Không kết nối được máy chủ"; "Buổi tập" và "BMI" vẫn hiện; sau khi bấm thì hiện điểm "23/11: 70". (c) hiện "Chưa có dữ liệu cân nặng"; "Nặng nhất" có giá trị "—" |
| FEDASH-09 | Tab Báo cáo: trạng thái rỗng (newbie) | `getMe` trả demo, `getDashboard` dashboard newbie, `getBodyProfile` profile newbie, `getWeightTrend` trả `points: []`, `listMuscleRecovery` trả `{ data: [], pagination: { next_cursor: null, has_more: false } }` | Hiện "Chưa có số đo cơ thể"; "Tuần này: 0 buổi", "Theo lịch: 0/0 buổi"; `queryByText(/Tuân thủ/)` là `null`; "Cần cân nặng và chiều cao để tính BMI"; "Chiều cao" kèm "Chưa có"; "Chưa có dữ liệu phục hồi". `queryByLabelText(/Thang BMI/)` là `null`. Nút "Ghi lại" vẫn hiện |
| FEDASH-10 | Tab Báo cáo: mục BMI | (a) dữ liệu như FEDASH-05. (b) `getDashboard` trả dashboard demo nhưng `latest_metrics { …, weight_kg 65, body_fat_pct null, bmi null, bmi_category null, bmr_kcal null, tdee_kcal null }` (persona unspecified), `getBodyProfile` trả profile newbie | (a) hiện "23,7", "Thừa cân", "1.665 kcal", "2.581 kcal", "18,4%", "172 cm"; có `getByLabelText("Thang BMI, giá trị 23,7")`. (b) hiện "Cần cân nặng và chiều cao để tính BMI"; các dòng "BMR", "TDEE", "% mỡ" có giá trị "—" (3 lần); "Chưa có"; `queryByLabelText(/Thang BMI/)` là `null` |
| FEDASH-11 | Component `LineChartCard`, `BmiScale` | (a) `<LineChartCard points={[{label:"26/10",value:71.5},{label:"02/11",value:71.1},{label:"23/11",value:70}]} formatValue={(v)=>formatNumber(v)} />`; bấm điểm "26/10: 71,5". (b) `<LineChartCard points={[]} />`. (c) `<BmiScale bmi={23.7} />`, `<BmiScale bmi={42} />` | (a) có 3 phần tử `button` với `accessibilityLabel` "26/10: 71,5", "02/11: 71,1", "23/11: 70"; hiện đủ nhãn "26/10", "02/11", "23/11". Bong bóng `getByLabelText("Giá trị đang chọn")` ban đầu chứa "70", sau khi bấm chứa "71,5". (b) hiện "Chưa có dữ liệu cân nặng". (c) có `accessibilityLabel` "Thang BMI, giá trị 23,7"; hiện đủ 7 nhãn "15", "16", "18,5", "23", "25", "30", "35". Với 42: render không lỗi, có "Thang BMI, giá trị 42" |
| FEDASH-12 | Tab Báo cáo: mục Phục hồi | (a) dữ liệu như FEDASH-05 (recovery demo). (b) `listMuscleRecovery` trả 2 nhóm đều `ready`. (c) `listMuscleRecovery` lần 1 reject lỗi mạng, lần 2 trả recovery demo; bấm "Thử lại" trong mục | `listMuscleRecovery` được gọi với `{ limit: 100 }`. (a) hiện "Phục hồi", "Ngực", "Mệt mỏi", "2%", "Tay sau", "Đang hồi phục", "60%"; `queryByText("Tay trước")` là `null`. (b) hiện "Mọi nhóm cơ đã sẵn sàng tập". (c) hiện "Không kết nối được máy chủ"; "Buổi tập" vẫn hiện; sau khi bấm thì hiện "Ngực" |
| FEDASH-13 | Tab Báo cáo: permission | (a) `getMe` trả editor. (b) `getMe` trả demo nhưng `permissions` chỉ có `body_metric:manage_own`. (c) `getMe` trả demo, `getDashboard` reject 403 `permission_denied` | (a) hiện "Bạn không có quyền xem báo cáo"; `getDashboard`, `getWeightTrend`, `getBodyProfile`, `listMuscleRecovery` không được gọi; không có nút "Xuất báo cáo tuần". (b) hiện "Hôm nay"; `queryByText("Phục hồi")` là `null` và `listMuscleRecovery` không được gọi; không có nút "Xuất báo cáo tuần" và link "Báo cáo đã xuất". (c) hiện "Bạn không có quyền thực hiện thao tác này" |
| FEDASH-14 | Tab Báo cáo: điều hướng | Dữ liệu như FEDASH-05; bấm lần lượt "Ghi lại", "Sửa chiều cao", "Báo cáo đã xuất" | `router.push` lần lượt với `"/stats/record-weight"`, `"/stats/height"`, `"/stats/reports"` |
| FEDASH-15 | Xuất báo cáo tuần thành công | Dữ liệu như FEDASH-05. Giả lập thời điểm hiện tại là `new Date(2026,10,29,9,0)` (fake timers chỉ giả `Date`, hoặc `jest.spyOn` tương đương). `createReport` trả promise tự điều khiển; bấm "Xuất báo cáo tuần" 2 lần khi còn chờ, rồi resolve report r-1. Spy `invalidateQueries` trên QueryClient của test | `createReport` gọi đúng 1 lần với đúng `{ report_type: "weekly_summary", period_start: "2026-11-16" }`. Sau khi resolve: `invalidateQueries` được gọi với `queryKey ["reports"]`; `router.push("/stats/reports")` được gọi 1 lần |
| FEDASH-16 | Xuất báo cáo tuần: lỗi | Như FEDASH-15; `createReport` reject lần lượt: 409 `report_already_exists`; 422 `validation_error` với `details=[{ field: "period_start", message: "Kỳ báo cáo chưa bắt đầu", code: "value_error" }]` và `message "Dữ liệu gửi lên không hợp lệ"`; 403 `permission_denied`; lỗi mạng | Hiện lần lượt: "Báo cáo tuần trước đã được xuất"; "Dữ liệu gửi lên không hợp lệ"; "Bạn không có quyền thực hiện thao tác này"; "Không kết nối được máy chủ". Mọi ca: `router.push` không được gọi; nút "Xuất báo cáo tuần" bấm lại được (lần sau gọi lại `createReport`) |
| FEDASH-17 | Báo cáo đã xuất: trạng thái (`ReportsScreen`) | `getMe` trả demo. `listReports`: (a) không bao giờ resolve; (b) lần 1 reject lỗi mạng, lần 2 trả `[r-1]`; bấm "Thử lại"; (c) reject 403 `permission_denied`; (d) trả `{ data: [], pagination: { next_cursor: null, has_more: false } }`. Bấm "Quay lại" | (a) có `getByLabelText("Đang tải...")`. (b) hiện "Không kết nối được máy chủ" và "Thử lại"; sau khi bấm thì hiện "Tuần 16/11/2026 – 22/11/2026"; `listReports` được gọi 2 lần. (c) hiện "Bạn không có quyền thực hiện thao tác này". (d) hiện "Chưa có báo cáo nào". "Quay lại" gọi `router.back()` |
| FEDASH-18 | Báo cáo đã xuất: dữ liệu và phân trang | `getMe` trả demo. `listReports` trang 1: `[r-1]`, `pagination { next_cursor: "c-2", has_more: true }`. Trang 2: r-2 (`period_start "2026-11-09"`, `period_end "2026-11-16"`, `summary` như r-1 nhưng `sessions_completed 2`, `adherence_pct null`, `avg_weight_kg null`), `has_more false`. Gọi `onEndReached` của danh sách 2 lần. Lặp lại trang 1 với `getMe` trả other | metric: hiện "Tuần 16/11/2026 – 22/11/2026", "3 buổi • 12.450 kg • 185 phút", "Tuân thủ 67%", "Cân nặng TB 70,3 kg"; `queryByText(/900/)` là `null`. Lần gọi 1 có `{ report_type: "weekly_summary", limit: 20 }` và không có `cursor` (hoặc `cursor` là `undefined`); lần gọi 2 có `cursor: "c-2"`; sau đó hiện "Tuần 09/11/2026 – 15/11/2026" và "2 buổi • 12.450 kg • 185 phút"; không có lần gọi thứ 3. imperial: hiện "Cân nặng TB 155 lb" và không có "70,3 kg" |
| FEDASH-19 | Ghi cân nặng thành công (`RecordWeightScreen`) | Spy `invalidateQueries`. (a) me demo: Cân nặng `"70,5"`, Tỷ lệ mỡ `"18,2"`, bấm "Lưu". (b) me other (`imperial`): Cân nặng `"154"`, Tỷ lệ mỡ trống. (c) me demo: Cân nặng `"70.456"`. `createMeasurement` resolve một `BodyMeasurement`. Bấm "Quay lại" | Cạnh ô Cân nặng hiện "kg" ở (a), "lb" ở (b). `createMeasurement` gọi đúng 1 lần với đúng: (a) `{ weight_kg: 70.5, body_fat_pct: 18.2 }`; (b) `{ weight_kg: 69.85 }` (không có key `body_fat_pct`, không có `measured_at`); (c) `{ weight_kg: 70.46 }`. Sau khi thành công: `invalidateQueries` được gọi với `queryKey ["dashboard"]`; `router.back()` được gọi. "Quay lại" gọi `router.back()` |
| FEDASH-20 | Ghi cân nặng: lỗi | me demo. Client: Cân nặng `"15"`; `"abc"`; `""`; Cân nặng `"70"` + Tỷ lệ mỡ `"1"`; `"71"`. Server: `createMeasurement` reject 409 `measurement_already_exists`; 422 `validation_error` với `details=[{ field: "weight_kg", message: "Cân nặng không hợp lệ", code: "value_error" }]`; lỗi mạng | Client: "Cân nặng phải từ 20 đến 400 kg" (3 ca đầu); "Tỷ lệ mỡ phải từ 2 đến 70%" (2 ca sau); `createMeasurement` không được gọi. Server: "Đã có lần đo tại thời điểm này"; "Cân nặng không hợp lệ" ngay dưới ô Cân nặng; "Không kết nối được máy chủ". Mọi ca: `router.back` không được gọi |
| FEDASH-21 | Sửa chiều cao thành công (`HeightScreen`) | Spy `invalidateQueries`. (a) `getBodyProfile` trả profile demo; đổi ô "Chiều cao (cm)" thành `"172,5"`, bấm "Lưu". (b) `getBodyProfile` trả profile newbie; nhập `"160"`, bấm "Lưu". `replaceBodyProfile` resolve profile mới | (a) ô điền sẵn "172"; `replaceBodyProfile` gọi đúng 1 lần với đúng `{ gender: "male", date_of_birth: "2003-05-10", height_cm: 172.5, activity_level_id: 3, experience_level_id: 1 }` (không có `updated_at`). (b) ô ban đầu rỗng; gọi với `{ gender: "unspecified", date_of_birth: null, height_cm: 160, activity_level_id: null, experience_level_id: null }`. Sau khi thành công: `invalidateQueries` được gọi với `["body","profile"]` và với `["dashboard"]`; `router.back()` được gọi |
| FEDASH-22 | Sửa chiều cao: lỗi và trạng thái | (a) `getBodyProfile` không bao giờ resolve. (b) `getBodyProfile` lần 1 reject lỗi mạng, lần 2 trả profile demo; bấm "Thử lại". (c) profile demo; nhập `"70"`, `"abc"`, `"251"`. (d) `replaceBodyProfile` reject 422 `validation_error` với `details=[{ field: "height_cm", message: "Chiều cao không hợp lệ", code: "value_error" }]`. (e) reject 403 `permission_denied` | (a) có `getByLabelText("Đang tải...")`. (b) hiện "Không kết nối được máy chủ" và "Thử lại"; sau khi bấm thì ô "Chiều cao (cm)" có giá trị "172". (c) cả 3 ca hiện "Chiều cao phải từ 80 đến 250 cm"; `replaceBodyProfile` không được gọi. (d) "Chiều cao không hợp lệ" ngay dưới ô. (e) "Bạn không có quyền thực hiện thao tác này". Mọi ca lỗi: `router.back` không được gọi |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Chỉ gọi endpoint ở §8.3** (`frontend-standards.md`, dòng "Báo cáo": `/dashboard`, `/body/...`, `/reports`, `/recovery`) cộng `GET /auth/me` qua `useMe`. Mọi endpoint dùng đều có trong `backend/app/api/v1/endpoints/` (`dashboard.py`, `body.py`, `reports.py`, `workout_routine.py`). KHÔNG gọi `/workout-sessions` (thuộc `fe-workout`), xem Q1.
2. **Mã lỗi** chỉ dùng mã đã đăng ký ở `Claude_api_respone.md` §10, §10.2: `permission_denied`, `validation_error`, `measurement_already_exists`, `report_already_exists`. `network_error` là hằng nội bộ `NETWORK_ERROR` của `errors.ts`, không phải mã backend. Token (`token_*`, `account_disabled`) do `client.ts` (core) xử lý. Rẽ nhánh theo `getErrorCode`, KHÔNG so `message`.
3. **Quyền** (doc 04 §7 ý 7; `01_rbac.sql`):
   - `/dashboard` và `/body/*` cần `body_metric:manage_own`; `/recovery/*` cần `workout:manage_own`; `/reports` cần `report:export_own`.
   - Thiếu quyền thì ẩn chức năng và không gọi API tương ứng.
   - Server trả 403 `permission_denied` (vd quyền bị thu hồi khi cache `me` còn cũ) thì hiện thông điệp ở bảng 2.4.
4. **"Không kcal"** chỉ áp dụng cho calo tiêu hao (`est_calories_burned_kcal`) trên `StatCard` và thẻ báo cáo (README ảnh 11; `frontend-standards.md` §8.3). BMR và TDEE vẫn hiện đơn vị "kcal", vì đó là đơn vị của chỉ số (`bmr_kcal`, `tdee_kcal`).
   - `StatCard` lấy số liệu **hôm nay** từ `dashboard.today`. `/dashboard` chỉ có khối lượng và số phút của ngày hôm nay; `this_week` không có hai số này.
5. **Kỳ xuất báo cáo** là tuần trước, tuần đã trọn vẹn: `previousWeekStart(new Date())`, tính theo ngày giờ máy.
   - Backend yêu cầu `period_start` là Thứ Hai và không ở tương lai (`report_service.py`), nên tuần trước luôn hợp lệ.
   - Seed demo đã có báo cáo của tuần trước (`95_test_media_reports.sql`), nên chạy app với demo sẽ gặp 409 `report_already_exists` và hiện thông điệp tương ứng. Đây là hành vi đúng (Q6).
6. **BMI** do server tính (`views/01_body.sql`). FE KHÔNG tính lại BMI, BMR, TDEE.
   - Nhãn phân loại lấy từ `bmi_category` (chuẩn châu Á – Thái Bình Dương: 18,5 / 23 / 25).
   - `BmiScale` dùng 6 dải với mốc `[15, 16, 18.5, 23, 25, 30, 35]`, nên kim luôn khớp nhãn của server ở các mốc 18,5 / 23 / 25. Căn cứ: WHO Western Pacific Region 2000, *The Asia-Pacific perspective: Redefining obesity and its treatment* (thừa cân ≥ 23, béo phì độ I ≥ 25, độ II ≥ 30), cộng mốc gầy độ nặng < 16 của WHO. Ảnh mẫu 12 dùng thang WHO quốc tế (25/30/35/40), đồ án dùng thang châu Á để khớp backend (Q4).
   - Màu 6 dải chỉ lấy token có sẵn trong `theme.ts` (mục 4), không viết cứng mã màu.
7. **Biểu đồ** vẽ bằng `react-native-svg` (đã có trong `package.json`). Không thêm `victory-native` hay `react-native-wagmi-charts` mà "Mô tả dự án" gợi ý (`allow_new_dependencies: no`).
   - Mỗi điểm là trung bình tuần (`avg_weight_kg`) của `GET /dashboard/weight-trend`. "Tháng" = `month` (5 tuần), "3 Tháng" = `3months` (13 tuần), đúng bước 4 của chức năng 3.
   - Cảnh báo chững cân dùng `dashboard.is_plateau` (bước 4: "Phát cảnh báo nếu tiến độ bị đứng yên").
8. **Đơn vị** theo `fe-auth` §6 ý 10: API dùng kg; hiển thị và nhập theo `unit_system`, `null` coi như metric; 1 lb = 0,45359237 kg.
   - Làm tròn khi gửi: cân nặng 2 chữ số (`weight_kg numeric(5,2)`), % mỡ 1 chữ số (`numeric(4,1)`), chiều cao 1 chữ số (`height_cm numeric(5,1)`).
   - Giới hạn theo CHECK trong `05_body.sql`: cân nặng 20–400 kg, % mỡ 2–70, chiều cao 80–250 cm.
   - Chiều cao luôn hiển thị và nhập bằng cm (Q5). Số theo vi-VN, ngày `dd/mm/yyyy` (`frontend-standards.md` §4).
9. **Ghi cân nặng** không gửi `measured_at` (server mặc định là hiện tại, `CreateBodyMeasurementRequest`). Thành công thì invalidate `['dashboard']`; vì `useWeightTrend` có key con của `['dashboard']`, biểu đồ cũng được tải lại, đúng bước 2 "cập nhật điểm dữ liệu mới lên biểu đồ".
10. **Sửa chiều cao** dùng `PUT /body/profile`, phải gửi đủ mọi field (`ReplaceBodyProfileRequest`). FE lấy nguyên các field khác từ `GET /body/profile`, chỉ thay `height_cm`. Không cho sửa các field khác ở module này.
11. **"Phục hồi"** gọi `GET /recovery/muscle-groups?limit=100` một lần (giới hạn tối đa của API). Số nhóm cơ có vùng Heatmap nhỏ hơn 100, nên không cần phân trang. Seed không có dự đoán AI, nên mọi nhóm cơ đều `ready` (`test-dataset.md`): màn demo thật sẽ hiện "Mọi nhóm cơ đã sẵn sàng tập".
12. **Route màn phụ** nằm dưới `src/app/stats/` (`/stats/record-weight`, `/stats/height`, `/stats/reports`). Lý do: tránh trùng đường dẫn `/report` của tab `(tabs)/report.tsx`. Cách làm giống `account/` của `fe-auth`.
13. **Component chung mới**: `LineChartCard`, `BmiScale` (`frontend-standards.md` §8.2 giao cho `fe-dashboard`). Chỉ được sửa component có sẵn ở hai chỗ:
    - thêm export vào `index.ts`;
    - thêm `accessibilityLabel={moreLabel}` vào link của `SectionHeader` (`frontend-standards.md` §4: phần tử bấm được phải có `accessibilityLabel`).
14. **Dùng lại, không viết lại**: `useMe`, `formatNumber`, `formatDate`, `parseDecimalVi`, `kgToLb`, `lbToKg`, `formatWeight`, `toFormErrors`, `screenErrorMessage`, `buildWeek`, `TextField`, `Page<T>`.
15. Không thêm thư viện, không sửa file core. Nếu thấy bắt buộc phải sửa core thì dừng lại và báo, không tự sửa.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** "Lịch sử" ở ảnh mẫu 11 cần biết ngày nào trong tuần đã tập (dấu tick trên `WeekStrip`), chuỗi ngày hiện tại và chuỗi tốt nhất (ngọn lửa trên `ScreenHeader`). `GET /dashboard` hiện chỉ trả số đếm trong `this_week`. Đề xuất module backend `body-dashboard` thêm vào `DashboardResponse`: `this_week.trained_dates: date[]` (ngày địa phương có buổi `completed`), `current_streak_days: int`, `best_streak_days: int`. Hoặc nhóm cho phép `fe-dashboard` gọi `GET /workout-sessions?status=completed` (ngoài danh sách API ở §8.3). Hiện tại `WeekStrip` chỉ đánh dấu hôm nay và không hiện chuỗi ngày.
- **Q2.** Xem, lưu và chia sẻ ảnh PNG của báo cáo (bước 5: "lưu về máy hoặc chia sẻ lên mạng xã hội"). `GET /reports/{id}/image` cần Bearer, nhưng module không được tự gắn header (`frontend-standards.md` §3). Lưu và chia sẻ cần thư viện mới (`expo-file-system`, `expo-sharing` hoặc `expo-media-library`). Đề xuất: `fe-core` thêm hàm tải nhị phân qua `api` và nhóm duyệt thêm thư viện, sau đó chạy lại module với `allow_new_dependencies: yes`.
- **Q3.** Lối vào "Nhật ký ảnh" trên tab Báo cáo (§8.3) phụ thuộc route của `fe-progress-gallery`, hiện chưa có. Khi có route, thêm một nút điều hướng.
- **Q4.** Xác nhận thang `BmiScale` theo chuẩn châu Á (mốc 15/16/18,5/23/25/30/35) thay cho thang WHO quốc tế của ảnh mẫu. Có cần thêm 6 token màu BMI riêng vào `src/styles/theme.ts` (file core, owner `fe-core`) thay cho các token đang mượn không?
- **Q5.** Với `unit_system = imperial`, chiều cao có cần hiển thị và nhập bằng inch/feet không? Hiện luôn dùng cm.
- **Q6.** "Xuất báo cáo tuần" nên xuất tuần trước (đang chốt) hay tuần hiện tại? Có cần cho chọn kỳ (tuần/tháng khác) không?
