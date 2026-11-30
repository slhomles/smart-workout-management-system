---
module: fe-video-analysis
branch: feat/add-video-analysis-screen
commit_scope: fe-video-analysis
owner: member3
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE phân tích video tải lên: theo dõi job phân tích video của một hiệp và xem kết quả (điểm, % đúng form, số rep)

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module dựng phần React Native (Expo) cho **luồng video phía server** của **chức năng số 6, Đếm Set/Rep và Đo Tempo**, cùng kịch bản "Option 1B: Xử lý video tải lên" của chức năng 5 trong "Mô tả dự án". Người dùng mở một hiệp đã ghi và xem các lần gửi video phân tích của hiệp đó. App tự theo dõi trạng thái job (`queued` → `processing` → `completed`/`failed`) và hiện kết quả AI trả về: điểm kỹ thuật, % đúng form, số rep AI đếm, nhận xét.

| Bước (Mô tả dự án, mục 5 Option 1B / mục 6) | Màn hình / hành vi trong module |
|---|---|
| 1. Upload video MP4 cho một hiệp | Lối vào "Phân tích video hiệp N" trên bảng hiệp. Backend **chưa có route nhận file video**, nên màn chỉ hiện thông báo "Tải video mới" (mục 2.2). Hàm `createVideoJob` và bảng thông điệp lỗi đã có sẵn để nối vào khi backend có route upload (Q1) |
| 2. Chờ xử lý (đóng app hoặc làm việc khác) | Danh sách job của hiệp, lấy bằng `GET /ai/video-jobs?set_id=`. Khi còn job `queued`/`processing` thì tự tải lại sau mỗi 5 giây |
| 3. AI phân tích | Không có thao tác. Trạng thái "Đang phân tích" |
| 4. Trả kết quả (push notification) | Push nằm ngoài phạm vi (Q4). App phát hiện job vừa chuyển sang `completed` khi tải lại, rồi làm mới dữ liệu buổi tập |
| 5. Xem báo cáo: video khung xương, điểm tổng quan (vd 85/100), nhận xét | Thẻ kết quả gồm điểm, % đúng form, số rep, `feedback_summary`. Phát video khung xương và biểu đồ quỹ đạo thanh tạ nằm ngoài phạm vi (Q2, Q5) |

Hiện trạng code (đã kiểm tra bằng Glob/Grep/Read):
- **Backend** (`backend/app/api/v1/endpoints/video_jobs.py`, `schemas/video_job.py`):
  - `POST /api/v1/ai/video-jobs` nhận `{set_id, source_video_media_id}` và trả `202` + `VideoJobResponse`.
  - `GET /api/v1/ai/video-jobs` có lọc `status`, `set_id`, cursor `limit` (1..100, mặc định 20); trả `Page[VideoJobResponse]`, sắp mới nhất trước. Cả hai cần `ai:use`.
  - **Không có** `GET /ai/video-jobs/{id}`, dù header `Location` trỏ tới đó (set-rep-tempo Q2).
  - **Không có** route upload `/media` (chỉ có `GET /media/{id}` và `GET /media/{id}/content`).
  - Video kết quả có `uploaded_by_user_id` NULL, nên `GET /media/{id}` trả `404 not_found` cho chủ job (be-video-worker-api Q8, be-media-delivery Q2).
- **Frontend đã có, dùng lại, KHÔNG viết lại:**
  - core, chỉ dùng, KHÔNG sửa: `src/services/api/client.ts` (`api`), `src/services/api/errors.ts` (`getErrorCode`, `getFieldErrors`, `getErrorMessage`, `NETWORK_ERROR`), `src/styles/theme.ts` (`useTheme`, `spacing`, `radius`, `sizes`, `typography`);
  - `src/hooks/auth/useMe.ts` (`useMe`, `me.permissions: string[]`), `src/types/page.ts` (`Page<T>`), `src/utils/format.ts` (`formatNumber`, `formatDate`), `src/screens/profile/screen-error.ts` (`screenErrorMessage`), `src/screens/auth/form-errors.ts` (`PERMISSION_DENIED_MESSAGE`);
  - component chung: `Screen` (có `scroll={false}`), `AppText`, `StatCard`, `LoadingState` (mặc định "Đang tải..."), `ErrorState` (nút "Thử lại"), `EmptyState`;
  - `src/app/workout/_layout.tsx` (Stack, chuyển về `/login` khi chưa đăng nhập), `src/screens/workout/SetTable.tsx`, `src/screens/workout/WorkoutSessionScreen.tsx`, `src/types/workout.ts` (`ExerciseSet.id: number`, `ExerciseRef.supports_ai_tracking`);
  - fixture test `frontend/test-utils/fe-workout-fixtures.tsx` (`apiError`, `networkError`, `neverResolves`, `cleanupClients`…), `fe-workout-session-screen.tsx`.
- `package.json` **không có** thư viện chọn file (`expo-image-picker`, `expo-document-picker`) và cũng không có trình phát video (`expo-video`, `expo-av`).

## 2. Phạm vi

### 2.1. Màn hình (theo `frontend-standards.md` §8.3, dòng "(từ bài tập/hiệp) Phân tích video")

| Màn hình (file trong `src/screens/`) | Route (`src/app/`) | Ảnh mẫu (`docs/ui-refs/home-workout/`) | Endpoint backend (qua `api`, base `/api/v1`) và quyền |
|---|---|---|---|
| Phân tích video của một hiệp `workout/video/VideoAnalysisScreen.tsx` (tách `VideoJobCard.tsx` và các file con trong `workout/video/`) | `workout/video/[setId].tsx` → `/workout/video/{setId}`, params `set_no`, `exercise_name` | Không có ảnh riêng (§8.3 ghi "—"). Phong cách lấy từ `04-home-stretch-goals.jpg` (nhóm danh sách trong thẻ trắng) và `11-report-history-weight.jpg` (`StatCard` 3 chỉ số) | `GET /auth/me` (qua `useMe`). `GET /ai/video-jobs` (`ai:use`). `POST /ai/video-jobs` (`ai:use`): chỉ có hàm service, chưa nối UI (Q1) |
| Lối vào trên bảng hiệp: sửa `workout/SetTable.tsx` và `workout/WorkoutSessionScreen.tsx` | `/workout/session/{id}` (đã có) | `09-workout-ready.jpg` (bảng hiệp đã dựng) | Không gọi API mới |

- Route `src/app/workout/video/[setId].tsx` chỉ là file mỏng: `export { default } from '@/screens/workout/video/VideoAnalysisScreen';` (`frontend-standards.md` §2). Nằm dưới `src/app/workout/_layout.tsx` có sẵn, KHÔNG sửa layout.
- Không thêm tab. Không sửa file core.

### 2.2. Luồng bắt buộc

**Lối vào (bảng hiệp):**
- `SetTable` nhận thêm prop **tuỳ chọn** `onAnalyzeVideo?: (set: ExerciseSet) => void`. Các prop hiện có giữ nguyên, nên test `fe-workout-*` vẫn phải pass.
- Nút icon `videocam-outline` chỉ hiện trên **hàng đã ghi** (`row.logged !== null`) khi có đủ hai điều kiện: prop `onAnalyzeVideo` được truyền, và `exercise.item.exercise.supports_ai_tracking === true`.
  - Nút là `Pressable` có `accessibilityRole="button"` và `accessibilityLabel="Phân tích video hiệp {set_no}"`. Vùng chạm ≥ `sizes.touch`.
- `WorkoutSessionScreen` chỉ truyền `onAnalyzeVideo` khi `me.permissions` chứa `"ai:use"`. Bấm nút gọi:
  `router.push({ pathname: '/workout/video/[setId]', params: { setId: String(set.id), set_no: String(set.set_no), exercise_name: <current.item.exercise.name> } })`.

**Màn phân tích video** (`setId`, `set_no`, `exercise_name` lấy từ `useLocalSearchParams`):
1. **Đầu màn** luôn hiện:
   - nút chỉ có icon, `accessibilityLabel="Quay lại"`, gọi `router.back()`;
   - tiêu đề `display` "PHÂN TÍCH VIDEO";
   - dòng phụ "{exercise_name} • Hiệp {set_no}". Thiếu `exercise_name` thì chỉ hiện "Hiệp {set_no}". Thiếu cả hai thì bỏ dòng.
2. **Kiểm tham số:** `parseSetId(setId)` trả `null` thì hiện `EmptyState` tiêu đề "Không tìm thấy hiệp tập" kèm nút "Quay lại" (có chữ, gọi `router.back()`). KHÔNG gọi API video.
3. **Quyền** (doc 04 §7 ý 7, chỉ dựa `me.permissions`):
   - `useMe` đang tải: `LoadingState`;
   - `useMe` lỗi: `ErrorState` với `screenErrorMessage(err)` và "Thử lại" (refetch);
   - thiếu `"ai:use"`: `EmptyState` "Bạn không có quyền dùng tính năng phân tích video", KHÔNG gọi `listVideoJobs`.
4. **Mục "Tải video mới"** (hiện khi có quyền): tiêu đề "Tải video mới" và dòng chữ cố định "Chưa tải video lên được từ ứng dụng. Bạn vẫn theo dõi được các lần phân tích đã gửi." Mục này KHÔNG có nút chọn file (Q1).
5. **Mục "Các lần phân tích"**, dùng `useVideoJobs(setIdNumber)`:
   - đang tải trang đầu: `LoadingState`;
   - lỗi: `ErrorState` với `screenErrorMessage(err)`. `permission_denied` hiện "Bạn không có quyền thực hiện thao tác này". Lỗi mạng hiện "Không kết nối được máy chủ". Nút "Thử lại" gọi `refetch`;
   - rỗng (mọi trang `data = []`): `EmptyState` "Chưa có lần phân tích nào cho hiệp này";
   - có dữ liệu: `FlatList` với `keyExtractor = job.id`, item là `VideoJobCard` bọc `React.memo`, theo đúng thứ tự server trả. `onEndReached` gọi `fetchNextPage()` chỉ khi `hasNextPage && !isFetchingNextPage`.
   - Màn dùng `Screen scroll={false}`. Đầu màn và mục "Tải video mới" đặt trong `ListHeaderComponent`, để không lồng `FlatList` trong `ScrollView`.
6. **`VideoJobCard`**:
   - Dòng trạng thái gồm icon và chữ `VIDEO_JOB_STATUS_LABELS[status]`. Màu không là tín hiệu duy nhất (§10.1). Icon trang trí ẩn khỏi trình đọc màn hình.
   - Dòng "Gửi lúc {formatJobTime(created_at)}".
   - `completed`:
     - `StatCard` với `stats = [{ icon: 'trophy-outline', value: formatScore(overall_score), label: 'Điểm /100' }, { icon: 'checkmark-done-outline', value: formatPercent(correct_form_pct), label: 'Đúng form' }, { icon: 'repeat-outline', value: formatCount(detected_rep_count), label: 'Rep AI đếm' }]`;
     - nếu `feedback_summary` khác null và không rỗng: dòng "Nhận xét: {feedback_summary}";
     - nếu `finished_at` khác null: dòng "Xong lúc {formatJobTime(finished_at)}".
   - `failed`: dòng "Không phân tích được video này. Hãy thử gửi video khác." Không có lý do lỗi thô (backend không trả `error_message`, Q6).
   - `queued`/`processing`: dòng "Kết quả sẽ tự cập nhật khi AI xử lý xong."
   - `cancelled`: chỉ dòng trạng thái và thời gian.
7. **Theo dõi trạng thái:**
   - `useVideoJobs` đặt `refetchInterval = (query) => videoJobsRefetchInterval(<mọi job trong query.state.data.pages>)`. Còn job đang chờ thì 5000 ms, không còn thì `false`.
   - Mỗi khi dữ liệu mới về, hook so danh sách trước và sau bằng `newlyCompletedIds(prev, next)`. Mảng khác rỗng thì gọi `queryClient.invalidateQueries({ queryKey: ['workout-sessions'] })` **một lần cho mỗi lần dữ liệu đổi**, vì backend đã ghi đè `reps`/`source = 'ai_video'` của hiệp (set-rep-tempo SRT-16).

### 2.3. Service, kiểu, hook, hàm thuần (tên cố định để test mock thống nhất)

| Hàm | File | Gọi | Trả về |
|---|---|---|---|
| `listVideoJobs(params)` | `src/services/video-jobs.ts` | `api.get('/ai/video-jobs', { params })` (`set_id`, `status`, `limit`, `cursor`) | `Page<VideoJob>` (= `res.data`) |
| `createVideoJob(body)` | ″ | `api.post('/ai/video-jobs', body)` | `VideoJob` (= `res.data`, status 202) |

Mọi hàm trả `res.data`, không đọc `.data.data` (`Claude_api_respone.md` §1, §5).

**Kiểu** (`src/types/video-jobs.ts`), khớp `backend/app/schemas/video_job.py`, giữ snake_case:
- `VideoJobStatus` = `'queued' | 'processing' | 'completed' | 'failed' | 'cancelled'` (enum `JobStatus`).
- `VideoJob` có đúng 20 field:
  - `id`, `pose_analysis_id`, `session_id`, `source_video_media_id` là `string` (UUID); `result_video_media_id` là `string | null`;
  - `set_id`, `exercise_id` là `number`; `exercise_name`, `model_name`, `model_version` là `string`; `status` là `VideoJobStatus`;
  - `overall_score`, `correct_form_pct`, `detected_rep_count` là `number | null`; `feedback_summary` là `string | null`;
  - `queued_at`, `created_at` là `string` (ISO UTC); `started_at`, `finished_at`, `analyzed_at` là `string | null`.
- `CreateVideoJobRequest` = `{ set_id: number; source_video_media_id: string }`.
- `ListVideoJobsParams` = `{ set_id?: number; status?: VideoJobStatus; limit?: number; cursor?: string }`.

**Hook** `src/hooks/workout/useVideoJobs.ts`:
- `useVideoJobs(setId: number | null)` dùng `useInfiniteQuery` với key `['video-jobs', setId]`, `enabled` khi `setId !== null` và hook được gọi sau khi đã kiểm quyền.
- `queryFn`: `listVideoJobs({ set_id: setId, limit: 20, cursor: pageParam })`. Trang đầu không có `cursor`.
- `getNextPageParam = (p) => p.pagination.has_more ? p.pagination.next_cursor : undefined`.
- `refetchInterval` và invalidate theo mục 2.2 ý 7.

**Hàm thuần** `src/screens/workout/video/video-job-format.ts`:
- `parseSetId(value: string | string[] | undefined): number | null`: chỉ nhận chuỗi số nguyên dương thập phân (`/^[1-9]\d*$/`) và `≤ Number.MAX_SAFE_INTEGER`. Mảng, `undefined`, chuỗi rỗng, `"0"`, `"-1"`, `"1.5"`, `"abc"`, `" 12"` đều trả `null`.
- `VIDEO_JOB_STATUS_LABELS: Record<VideoJobStatus, string>` = `{ queued: 'Đang chờ xử lý', processing: 'Đang phân tích', completed: 'Đã phân tích xong', failed: 'Phân tích thất bại', cancelled: 'Đã huỷ' }`.
- `isPendingJob(job)`: `true` khi `status` là `queued` hoặc `processing`.
- `VIDEO_JOB_POLL_MS = 5000`, kèm comment ghi căn cứ `06-ai-contracts.md` §3.3 (`AI_WORKER_POLL_SECONDS` mặc định 5 giây).
- `videoJobsRefetchInterval(jobs: VideoJob[]): number | false`: `VIDEO_JOB_POLL_MS` nếu có ít nhất một job đang chờ, ngược lại `false` (kể cả mảng rỗng).
- `newlyCompletedIds(prev: VideoJob[] | undefined, next: VideoJob[]): string[]`: `id` của các job **đang chờ** trong `prev` mà có `status === 'completed'` trong `next`, theo thứ tự của `next`. `prev` là `undefined` thì trả `[]`.
- `formatScore(v: number | null)`: `null` → `"—"`, còn lại `formatNumber(v, 1)`.
- `formatPercent(v: number | null)`: `null` → `"—"`, còn lại `formatNumber(v, 0) + '%'`.
- `formatCount(v: number | null)`: `null` → `"—"`, còn lại `String(v)`.
- `formatJobTime(iso: string)`: theo **giờ máy**, dạng `dd/mm/yyyy HH:mm` (2 chữ số, 24 giờ). Chuỗi không parse được thì giữ nguyên.

**Thông điệp lỗi tạo job** `src/screens/workout/video/video-job-errors.ts`, `createVideoJobErrorMessage(err: unknown): string`. Rẽ nhánh theo `getErrorCode`/`getFieldErrors`, KHÔNG so `message`:
- `exercise_set_not_found` → "Không tìm thấy hiệp tập";
- `validation_error` có `details[].field === 'set_id'` → "Bài tập của hiệp này chưa hỗ trợ AI phân tích video";
- `validation_error` có `details[].field === 'source_video_media_id'` (và không có `set_id`) → "Video không hợp lệ hoặc chưa tải lên xong";
- `permission_denied` → `PERMISSION_DENIED_MESSAGE` ("Bạn không có quyền thực hiện thao tác này");
- lỗi mạng (`network_error`) → "Không kết nối được máy chủ";
- còn lại → `getErrorMessage(err)`.

## 3. Ngoài phạm vi

- **Chọn và tải file video lên:** cần route upload ở backend và thư viện chọn file (Q1). Chưa có nút tải video.
- **Phát video khung xương** (`result_video_media_id`): `GET /media/{id}` đang trả 404 cho video do hệ thống sinh, và chưa có trình phát video (Q2). Module KHÔNG gọi `/media`.
- `GET /ai/video-jobs/{id}`, huỷ job: chưa có route (Q3).
- Push notification "Video của bạn đã phân tích xong" (Q4). Biểu đồ quỹ đạo thanh tạ, lỗi tư thế (Q5). Lý do lỗi chi tiết khi `failed` (Q6).
- Lối vào từ lịch sử buổi đã kết thúc (màn tổng kết không có danh sách hiệp, Q7). Camera AI realtime (`fe-ai-trainer`).
- Route worker `/ai/video-jobs/claim|…/result|…/failure` (chỉ dành cho worker).
- **Không sửa:** file core (`frontend-standards.md` §2), `package.json`/lockfile, `src/app/workout/_layout.tsx`, `src/services/workout.ts`, `src/types/workout.ts`, component chung đang có trong `src/components/common/`.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- "Mô tả dự án": mục 5 Option 1B (bảng kịch bản 5 bước), mục 6.
- `docs/guides/frontend-standards.md`: toàn bộ, đặc biệt §2 (layout, file core), §3 (`res.data`, `getErrorCode`, `useInfiniteQuery`, snake_case, UUID là string), §4 (4 trạng thái), §6 (ID test ở đầu tên `it`), §8.2, §8.3, §10.
- `docs/architecture/Claude_api_respone.md`: §1, §3, §5 (cursor), §10 (`permission_denied`, `validation_error`, `exercise_set_not_found` ở §10.3).
- `docs/architecture/06-ai-contracts.md` §3 (vòng đời job, chu kỳ 5 giây). `docs/architecture/04-auth-strategy.md` §2.1 (`ai:use`, kể cả upload video), §7.
- `docs/features/set-rep-tempo.md`: §2.1, §5 (KEYS-VJ), §6 ý 9, 11, Q2, Q4–Q9. `docs/features/be-video-worker-api.md` Q8. `docs/features/fe-workout.md` §2.2 "Đang tập" (bảng hiệp) và §2.3.
- Code: `backend/app/schemas/video_job.py`, `backend/app/api/v1/endpoints/video_jobs.py`, `frontend/src/screens/workout/SetTable.tsx`, `WorkoutSessionScreen.tsx`, `frontend/src/hooks/workout/*.ts` (mẫu React Query), `frontend/__tests__/fe-workout-session.test.tsx`, `frontend/test-utils/fe-workout-*.tsx` (mẫu mock `expo-router`, `@/services/auth`, `apiError`).
- **Giao diện** (agent không nhìn được ảnh, nên làm theo mô tả):
  - Màn không có ảnh mẫu riêng. Đầu màn theo kiểu tiêu đề `display` VIẾT HOA (ảnh 01, 11).
  - Mỗi job là thẻ `surface` bo `radius.card`, padding 16–20, cách nhau 12 (ảnh 04). Kết quả dùng `StatCard` (ảnh 11).
  - Mục "Tải video mới" là thẻ `surfaceMuted` có chữ `body`. Chữ quan trọng KHÔNG dùng `textMuted` trên nền `surfaceMuted` (§10.1).
  - Màu trạng thái lấy từ token: `primary` cho `completed`, `flame` cho `failed`, `textMuted` cho các trạng thái còn lại; luôn kèm chữ.
  - Icon chỉ lấy từ `@expo/vector-icons` (Ionicons). Không emoji, không mã hex trong màn.
- **Quy tắc UI/UX §10 áp dụng:**
  - nút "Quay lại" chỉ có icon thì có `accessibilityLabel`, nút có chữ thì có `accessibilityRole="button"`;
  - vùng chạm ≥ 44 pt, dùng `Pressable` có phản hồi khi nhấn;
  - danh sách phân trang dùng `FlatList` + `keyExtractor` + item `React.memo`, `fetchNextPage` trong `onEndReached`, style trong `StyleSheet.create`;
  - `SafeAreaView` qua `Screen`;
  - chế độ tối kiểm riêng;
  - màn không có ô nhập, nên không cần `KeyboardAvoidingView`;
  - không có thao tác phá huỷ.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test jest có ID ở đầu tên (`it('FEVA-01 …')`) và tất cả các test đó pass.

Quy ước chung:
- **File test:** `frontend/__tests__/fe-video-analysis-*.test.ts(x)`. Fixture dùng chung: `frontend/test-utils/fe-video-analysis-fixtures.tsx`.
- **Mock:**
  - mock `@/services/video-jobs` và `@/services/auth` (cho `useMe`), riêng FEVA-01 mock `@/services/api/client`;
  - `expo-router` mock giống `fe-workout-session.test.tsx` (`router.push/replace/back`, `useLocalSearchParams`);
  - test màn đang tập mock thêm `@/services/workout` và `react-native-body-highlighter`;
  - KHÔNG gọi backend thật. Lỗi API dựng bằng `apiError(status, code, details?)` / `networkError()` như fixture fe-workout.
- **Dữ liệu giả** (khớp `VideoJobResponse`, đủ 20 field):
  - `JOB_DONE`: `id 'a1b2c3d4-0000-4000-8000-000000000001'`, `set_id 1024`, `exercise_name 'Squat với tạ đòn'`, `status 'completed'`, `overall_score 85`, `correct_form_pct 90`, `detected_rep_count 3`, `feedback_summary 'Tempo đều, hạ chậm 3 giây'`, `result_video_media_id` là một UUID, `finished_at`/`analyzed_at` khác null.
  - `JOB_FAILED`: `id …0002`, `status 'failed'`, các field kết quả `null`.
  - `JOB_QUEUED`: `id …0003`, `status 'queued'`, các field kết quả `null`.
  - `JOB_PROC`: `id …0004`, `status 'processing'`.
  - `PAGE(jobs, next_cursor = null)` = `{ data: jobs, pagination: { next_cursor, has_more: next_cursor !== null } }`.
- **Me:** `ME_AI` có `permissions` chứa `"ai:use"` và `"workout:manage_own"`. `ME_NO_AI` có `"workout:manage_own"` nhưng không có `"ai:use"`.
- **Params màn:** `{ setId: '1024', set_no: '1', exercise_name: 'Squat với tạ đòn' }`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FEVA-01 | `listVideoJobs`, `createVideoJob` (`src/services/video-jobs.ts`) | Mock `api.get` và `api.post` trả `{ data: X }`. Gọi `listVideoJobs({ set_id: 1024, limit: 20 })` và `createVideoJob({ set_id: 1024, source_video_media_id: 'e7a2c9d1-3f48-4b5e-9c06-1d2e3f4a5b6c' })` | `api.get` được gọi đúng 1 lần với `('/ai/video-jobs', { params: { set_id: 1024, limit: 20 } })`. `api.post` được gọi với `('/ai/video-jobs', <body y nguyên>)`. Mỗi hàm trả **đúng** `X` (`toBe`), không phải `{ data: X }` |
| FEVA-02 | `parseSetId` | `'1024'`, `'1'`, `String(Number.MAX_SAFE_INTEGER)`; `undefined`, `''`, `'0'`, `'-1'`, `'1.5'`, `'abc'`, `' 12'`, `'9007199254740993'`, `['1']` | Ba giá trị đầu trả lần lượt `1024`, `1`, `Number.MAX_SAFE_INTEGER`. Mọi giá trị còn lại trả `null` |
| FEVA-03 | `VIDEO_JOB_STATUS_LABELS`, `isPendingJob`, `videoJobsRefetchInterval`, `VIDEO_JOB_POLL_MS` | Đủ 5 trạng thái; `videoJobsRefetchInterval([])`, `([JOB_DONE, JOB_FAILED])`, `([JOB_DONE, JOB_QUEUED])`, `([JOB_PROC])` | Nhãn đúng từng chữ như mục 2.3. `isPendingJob` chỉ `true` với `queued`, `processing`. `VIDEO_JOB_POLL_MS === 5000`. Kết quả lần lượt `false`, `false`, `5000`, `5000` |
| FEVA-04 | `newlyCompletedIds` | (a) `prev = undefined`; (b) `prev [JOB_QUEUED, JOB_PROC]`, `next` là cùng 2 id với `status` lần lượt `completed`, `processing`; (c) `prev [JOB_PROC]`, `next` cùng id với `failed`; (d) `prev [JOB_DONE]`, `next [JOB_DONE]`; (e) `prev [JOB_QUEUED]`, `next` = `[<job mới completed id …0009>, <JOB_QUEUED đã completed>]` | (a) `[]`; (b) `['…0003']`; (c) `[]`; (d) `[]` (đã completed từ trước); (e) `['…0003']` (job mới không có trong `prev` thì không tính) |
| FEVA-05 | `formatScore`, `formatPercent`, `formatCount`, `formatJobTime` | `formatScore(85)`, `(72.25)`, `(0)`, `(100)`, `(null)`; `formatPercent(90)`, `(66.7)`, `(null)`; `formatCount(3)`, `(0)`, `(null)`; `formatJobTime(new Date(2026, 10, 26, 9, 5).toISOString())`, `formatJobTime('khong-phai-ngay')` | `"85"`, `"72,3"`, `"0"`, `"100"`, `"—"`; `"90%"`, `"67%"`, `"—"`; `"3"`, `"0"`, `"—"`; `"26/11/2026 09:05"` (đúng ở mọi múi giờ, vì mốc dựng bằng giờ địa phương); `"khong-phai-ngay"` |
| FEVA-06 | `createVideoJobErrorMessage` | (1) `apiError(404, 'exercise_set_not_found')`; (2) `apiError(422, 'validation_error', [{ field: 'set_id', code: 'ai_tracking_not_supported', message: 'x' }])`; (3) `422 validation_error` với `field 'source_video_media_id'`, `code 'invalid_media'`; (4) `apiError(403, 'permission_denied')`; (5) `networkError()`; (6) `apiError(500, 'internal_error')` có `message 'Lỗi máy chủ'` | Lần lượt: "Không tìm thấy hiệp tập"; "Bài tập của hiệp này chưa hỗ trợ AI phân tích video"; "Video không hợp lệ hoặc chưa tải lên xong"; "Bạn không có quyền thực hiện thao tác này"; "Không kết nối được máy chủ"; "Lỗi máy chủ" |
| FEVA-07 | `VideoAnalysisScreen`: đầu màn và lời gọi API | Params chuẩn, `getMe → ME_AI`, `listVideoJobs → PAGE([JOB_DONE])` | Có "PHÂN TÍCH VIDEO" và "Squat với tạ đòn • Hiệp 1". `getByLabelText('Quay lại')` bấm được và gọi `router.back` 1 lần. `listVideoJobs` được gọi đúng 1 lần với tham số bằng `{ set_id: 1024, limit: 20 }` (số, không phải chuỗi; không có `cursor` khác undefined) |
| FEVA-08 | `VideoAnalysisScreen`: đang tải | `listVideoJobs` trả `neverResolves()` | Có "Đang tải...". Không có "Chưa có lần phân tích nào cho hiệp này" và không có nút "Thử lại" |
| FEVA-09 | `VideoAnalysisScreen`: lỗi và thử lại | (a) Lần 1 `listVideoJobs` reject `apiError(503, 'service_unavailable', [], 'Hệ thống tạm thời không khả dụng')`, lần 2 trả `PAGE([JOB_DONE])`; (b) reject `apiError(403, 'permission_denied')`; (c) reject `networkError()` | (a) Hiện "Hệ thống tạm thời không khả dụng" và `getByRole('button', { name: 'Thử lại' })`. Bấm thì `listVideoJobs` được gọi lần 2 và hiện "Đã phân tích xong". (b) "Bạn không có quyền thực hiện thao tác này". (c) "Không kết nối được máy chủ" |
| FEVA-10 | `VideoAnalysisScreen`: rỗng | `listVideoJobs → PAGE([])` | Có "Chưa có lần phân tích nào cho hiệp này". Có mục "Tải video mới" với đúng câu "Chưa tải video lên được từ ứng dụng. Bạn vẫn theo dõi được các lần phân tích đã gửi.". Không có nút nào tên chứa "Tải" hoặc "Chọn video" |
| FEVA-11 | `VideoAnalysisScreen` / `VideoJobCard`: có dữ liệu | `listVideoJobs → PAGE([JOB_DONE, JOB_FAILED, JOB_QUEUED])`, với `JOB_DONE.created_at = new Date(2026, 10, 26, 10, 20).toISOString()` | Theo thứ tự xuất hiện: "Đã phân tích xong", "Phân tích thất bại", "Đang chờ xử lý". Thẻ `JOB_DONE` có "85", "Điểm /100", "90%", "Đúng form", "3", "Rep AI đếm", "Nhận xét: Tempo đều, hạ chậm 3 giây", "Gửi lúc 26/11/2026 10:20". Thẻ failed có "Không phân tích được video này. Hãy thử gửi video khác.". Thẻ queued có "Kết quả sẽ tự cập nhật khi AI xử lý xong.". Không có chuỗi `error_message`/`worker_id` nào |
| FEVA-12 | `VideoAnalysisScreen`: phân trang cursor | Lần 1 `PAGE([JOB_DONE], 'c2')`, lần 2 `PAGE([JOB_FAILED])`. Gọi `fireEvent(<FlatList>, 'onEndReached')` hai lần (lần 2 sau khi trang 2 về) | Lần gọi thứ 2 có tham số `{ set_id: 1024, limit: 20, cursor: 'c2' }`. Sau đó hiện cả "Đã phân tích xong" và "Phân tích thất bại". `onEndReached` lần 2 (`has_more = false`) không gọi thêm: tổng cộng đúng 2 lần. Danh sách render bằng `FlatList` (`UNSAFE_getByType(FlatList)` tồn tại) |
| FEVA-13 | `useVideoJobs` trong màn: tự theo dõi trạng thái | Fake timers. Lần 1 `PAGE([JOB_QUEUED])`; lần 2 `PAGE([<JOB_QUEUED với status 'completed', overall_score 70>])`. Spy `QueryClient.prototype.invalidateQueries` | Ban đầu "Đang chờ xử lý". Chưa tới 5000 ms (tiến 4000 ms) thì `listVideoJobs` vẫn 1 lần. Tiến tới 5000 ms thì gọi lần 2, hiện "Đã phân tích xong" và "70". `invalidateQueries` được gọi với `{ queryKey: ['workout-sessions'] }` đúng 1 lần. Tiến thêm 15000 ms thì `listVideoJobs` vẫn đúng 2 lần (ngừng tải lại khi không còn job chờ) |
| FEVA-14 | `VideoAnalysisScreen`: quyền và `useMe` | (a) `getMe → ME_NO_AI`; (b) `getMe` trả `neverResolves()`; (c) `getMe` reject `networkError()` | (a) "Bạn không có quyền dùng tính năng phân tích video"; `listVideoJobs` không được gọi; không có mục "Tải video mới". (b) "Đang tải..."; `listVideoJobs` không được gọi. (c) "Không kết nối được máy chủ" và nút "Thử lại"; `listVideoJobs` không được gọi |
| FEVA-15 | `VideoAnalysisScreen`: tham số hiệp sai | `useLocalSearchParams` trả lần lượt `{ setId: 'abc' }`, `{ setId: '0' }`, `{}` | Mỗi ca: "Không tìm thấy hiệp tập" và `getByRole('button', { name: 'Quay lại' })`, bấm thì gọi `router.back`. `listVideoJobs` không được gọi |
| FEVA-16 | Lối vào trên màn đang tập (`WorkoutSessionScreen` + `SetTable`) | `getMe → ME_AI`. Buổi `in_progress` có 1 bài `exercise { id: 10, name: 'Squat với tạ đòn', supports_ai_tracking: true }`, `target_sets` 3, đã ghi 1 hiệp `{ id: 501, set_no: 1 }` (dùng `sessionWithSets`/`mockSessionApi` của fixture fe-workout) | Có `getByLabelText('Phân tích video hiệp 1')` với `accessibilityRole` `button`. Không có `'Phân tích video hiệp 2'` (hàng chưa ghi). Bấm thì `router.push` được gọi đúng 1 lần với `{ pathname: '/workout/video/[setId]', params: { setId: '501', set_no: '1', exercise_name: 'Squat với tạ đòn' } }`. Không gọi `createSet`/`deleteSet` |
| FEVA-17 | Lối vào bị ẩn | (a) Như FEVA-16 nhưng `supports_ai_tracking: false`; (b) như FEVA-16 nhưng `getMe → ME_NO_AI`; (c) render `SetTable` trực tiếp, không truyền `onAnalyzeVideo`, với hàng đã ghi của bài có AI | Cả 3 ca: `queryByLabelText('Phân tích video hiệp 1')` là `null`. Các nút cũ "Xoá hiệp 1" và "Xác nhận hiệp 2" vẫn có. Mọi test `fe-workout-*.test.tsx` hiện có vẫn pass (kiểm khi chạy toàn bộ `jest`) |
| FEVA-18 | Route `src/app/workout/video/[setId].tsx` | Import default của file route và default của `@/screens/workout/video/VideoAnalysisScreen` | Hai default export là cùng một hàm (`toBe`). File route không chứa logic khác (chỉ re-export) |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Vị trí code.** Màn đặt trong `src/screens/workout/video/`, route `src/app/workout/video/[setId].tsx`, hook ở `src/hooks/workout/`.
   - Căn cứ: `frontend-standards.md` §2 chỉ cho dùng tên thư mục feature đã có. Màn mở "từ hiệp" (§8.3) và nằm trong Stack `workout/_layout.tsx` (đã chặn khi chưa đăng nhập).
   - Service và kiểu đặt file riêng `video-jobs.ts`, để không phình `services/workout.ts`/`types/workout.ts` của fe-workout.
2. **Được sửa 2 file của fe-workout** (cùng owner member3): `SetTable.tsx` (thêm prop tuỳ chọn và nút icon) và `WorkoutSessionScreen.tsx` (truyền handler khi có `ai:use`). Chỉ thêm, không đổi hành vi cũ. Test fe-workout phải pass nguyên trạng (FEVA-17).
   - `SetTable.tsx` hiện 123 dòng. Nếu thêm nút làm vượt ngưỡng §5 thì tách nút ra `workout/video/AnalyzeVideoButton.tsx`.
3. **Quyền** chỉ dựa vào `me.permissions` (`"ai:use"`; doc 04 §2.1: "Mọi tính năng AI (kể cả upload video phân tích) dùng chung quyền `ai:use`"). Không tự gắn header, không tự refresh token (`client.ts` lo, §3).
4. **Theo dõi job bằng danh sách lọc `set_id`** (`GET /ai/video-jobs?set_id=`). Lý do: backend chưa có `GET /ai/video-jobs/{id}` (Q3). Chu kỳ 5 giây theo `06-ai-contracts.md` §3.3 (`AI_WORKER_POLL_SECONDS` = 5).
   - Chỉ tải lại khi còn job `queued`/`processing`. Chạy nền thì React Query mặc định không tải lại.
   - Khi có job vừa `completed` thì invalidate `['workout-sessions']`, vì backend đã ghi đè rep của hiệp (set-rep-tempo §6 ý 9).
5. **Mã lỗi** chỉ rẽ nhánh theo mã đã đăng ký ở `Claude_api_respone.md` §10: `permission_denied`, `validation_error`, `exercise_set_not_found` (§10.3). Thêm hằng `network_error` của `errors.ts` (mã phía client, không phải mã API).
   - `ai_tracking_not_supported` và `invalid_media` chỉ là `details[].code`. Module rẽ nhánh theo `details[].field` (`set_id` / `source_video_media_id`) đúng như `video_job_service.py` trả.
   - `401` (`token_invalid`, `token_expired`) do `client.ts` và layout xử lý, module không xử lý riêng.
6. **Chưa có nút tải video.**
   - Không có route upload và cũng không có thư viện chọn file. `allow_new_dependencies: no`, vì chưa chốt được luồng upload phía backend: thêm thư viện lúc này không dùng được.
   - Màn hiện thông báo cố định. `createVideoJob` và `createVideoJobErrorMessage` làm sẵn và có test, để vòng sau chỉ cần thêm phần chọn file và upload.
7. **Không gọi `/media`.** Video kết quả có `uploaded_by_user_id` NULL nên `GET /media/{id}` trả 404 (`media_service.get_accessible_media`; be-video-worker-api Q8). Ngoài ra chưa có trình phát video. Vì vậy thẻ kết quả không có nút xem video (Q2).
8. **Hiển thị số:** `formatNumber` kiểu Việt Nam (`frontend-standards.md` §4). Điểm theo thang 0–100 ghi ở nhãn "Điểm /100", vì `StatCard` dùng chữ số rất lớn, chuỗi "85/100" dễ tràn cột trên màn rộng 375. Giờ hiển thị theo giờ máy (§3: chỉ đổi múi giờ khi hiển thị).
9. **Job `failed`** chỉ hiện thông điệp chung. `VideoJobResponse` không có `error_message` (set-rep-tempo §6 ý 11, Q9).
10. **Không sửa file core, không thêm thư viện.** Nếu thấy bắt buộc phải sửa `src/services/api/`, `theme.ts`, `_layout.tsx`, `jest.config.js`/`jest.setup.ts` hay `package.json` thì dừng lại và báo.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Backend chưa có route nhận file video, nên app không lấy được `source_video_media_id` để gọi `POST /ai/video-jobs`. Cần chốt luồng upload (`POST /api/v1/media` multipart hay presigned PUT + `pending_upload → available`), giới hạn dung lượng/thời lượng MP4, và module backend làm việc này (set-rep-tempo Q4, be-media-delivery mục 3). Sau đó cần cho phép thêm `expo-image-picker` hoặc `expo-document-picker` (`allow_new_dependencies: yes`) để vòng sau nối nút "Chọn video".
- **Q2.** Xem video khung xương cần hai việc:
  - (a) backend cho chủ job đọc video kết quả qua `/media/{id}`, theo phương án (b) ở Q2 của be-media-delivery: xét sở hữu qua `ai.v_pose_analysis_details`;
  - (b) thêm trình phát `expo-video`. Với lưu trữ local, `url` là đường dẫn tương đối cần header Bearer, nên trình phát phải gửi được header hoặc backend phải dùng presigned URL.

  Module nào làm, vòng nào?
- **Q3.** Câu hỏi mở: cần đăng ký mã `video_job_not_found` ở §10 (đề xuất status 404) để có `GET /api/v1/ai/video-jobs/{id}` (header `Location` của POST đang trỏ tới route chưa tồn tại). Khi có, màn có thể theo dõi từng job thay vì tải lại cả danh sách.
- **Q4.** Push notification "Video của bạn đã phân tích xong" (bước 4 của kịch bản) cần hạ tầng push (`user_devices.push_token`, `notified_at`) và thư viện `expo-notifications`. Module nào làm? (Trùng set-rep-tempo Q5.)
- **Q5.** Bước 5 của kịch bản có "biểu đồ quỹ đạo thanh tạ", nhưng `VideoJobResponse` chưa có `bar_path_points`/`posture_issues` (set-rep-tempo Q6). Có bổ sung vào API để FE vẽ không?
- **Q6.** Job `failed` chỉ hiện thông điệp chung. Có cần backend trả lý do thân thiện (vd "Không thấy người trong khung hình") không? (set-rep-tempo Q9.)
- **Q7.** Kịch bản gốc gửi video từ "lịch sử buổi tập", nhưng màn tổng kết/lịch sử hiện không liệt kê từng hiệp, nên vòng này chỉ có lối vào từ bảng hiệp của buổi đang tập. Có cần thêm danh sách hiệp ở màn tổng kết (sửa fe-workout) để gửi video cho buổi đã kết thúc không?
