---
module: fe-equipment-scanner
branch: feat/add-equipment-scanner-screen
commit_scope: fe-equipment-scanner
owner: member2
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: yes
---

# Module: FE Quét thiết bị: chụp hoặc chọn ảnh máy tập, nhận diện, gợi ý bài tập, thêm vào buổi tập

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module làm phần giao diện React Native (Expo) cho **chức năng số 7, Nhận diện thiết bị phòng tập và gợi ý bài tập** trong "Mô tả dự án". Chức năng này là "Google Lens cho phòng gym": người mới chụp một cỗ máy lạ, app cho biết đó là máy gì, gợi ý bài tập dùng máy đó, và cho thêm bài vào buổi tập hôm nay mà không phải gõ tìm kiếm.

| Bước (Mô tả dự án, mục 7) | Màn hình / thao tác trong module | API backend |
|---|---|---|
| 1. Quét thiết bị: mở "AI Scanner", hướng camera vào máy | Ô "Quét thiết bị" ở đầu tab Khám phá mở màn `/equipment-scanner`. Màn này có khung quét kèm hướng dẫn. Nút "Chụp ảnh" mở camera của hệ thống qua `expo-image-picker`; camera hệ thống tự lấy nét. Có thêm nút "Chọn từ thư viện" | — |
| 2. Phân tích ảnh: bấm chụp, gửi ảnh về server | Ảnh hợp lệ được gửi ngay sau khi chụp hoặc chọn | `POST /ai/equipment-scans` (multipart, field `image`) |
| 3. Nhận diện máy (chờ 1–2 giây) | Trong lúc chờ: ảnh xem trước và `LoadingState` "Đang nhận diện thiết bị...". Khi có kết quả: tên thiết bị top-1, độ tin cậy, các khả năng khác; cảnh báo khi `is_confident = false` | (response của POST) |
| 4. Gợi ý bài tập | Danh sách `suggested_exercises` (`ListItem`). Bấm một bài thì mở chi tiết bài tập của `fe-exercise-wiki`, nơi có GIF, các bước và lỗi thường gặp | (response của POST) |
| 5. "Thêm vào bài tập hôm nay" | Nút "Thêm vào buổi tập" trên từng bài gợi ý. Bài được thêm vào buổi `in_progress`; chưa có buổi nào thì tạo buổi mới. Thêm xong có nút "Mở buổi tập" | `GET /workout-sessions?status=in_progress`, `POST /workout-sessions`, `POST /workout-sessions/{id}/exercises` (`added_via = "equipment_scan"`), gọi qua `src/services/workout.ts` |

Hiện trạng code (đã kiểm tra):
- **Backend đã có** (module `equipment-recognition`): `backend/app/api/v1/endpoints/equipment_scans.py` với `POST` và `GET /api/v1/ai/equipment-scans`, quyền `ai:use`. Schema ở `backend/app/schemas/equipment_scan.py` (`EquipmentScanResponse`, `EquipmentPredictionSchema`, `SuggestedExerciseSchema`). `backend/app/schemas/workout.py` dòng 164: `AddSessionExerciseRequest.added_via` nhận `manual | wiki | equipment_scan`.
- **Frontend đã merge** `fe-core`, `fe-auth`, `fe-exercise-wiki`, `fe-workout`. Thư mục `src/screens/equipment-scanner/` mới có `.gitkeep`.
- Đã có sẵn và dùng lại (KHÔNG viết lại):
  - core, chỉ dùng, KHÔNG sửa: `src/services/api/client.ts` (`api`), `src/services/api/errors.ts` (`getErrorCode`, `getErrorMessage`, `NETWORK_ERROR`), `src/styles/theme.ts` (`useTheme`, `spacing`, `radius`, `sizes`).
  - hook, kiểu, service:
    - `src/hooks/auth/useMe.ts` (`useMe`), `src/types/auth.ts` (`Me`), `src/types/page.ts` (`Page<T>`);
    - `src/services/workout.ts` (`listSessions`, `startSession`, `addSessionExercise`), `src/types/workout.ts` (`WorkoutSession`, `WorkoutSessionSummary`, `SessionExercise`);
    - `src/hooks/workout/useInProgressSession.ts`: query key `['workout-sessions', 'in-progress']`.
  - tiện ích:
    - `src/utils/format.ts` (`formatNumber`);
    - `src/screens/exercise-wiki/wiki-utils.ts` (`hasPermission`);
    - `src/screens/auth/form-errors.ts` (`PERMISSION_DENIED_MESSAGE` = "Bạn không có quyền thực hiện thao tác này");
    - `src/screens/profile/MeStates.tsx` (trạng thái tải/lỗi của `useMe`).
  - component chung `src/components/common/`: `Screen`, `ScreenHeader`, `SectionHeader`, `ListItem`, `MediaThumb`, `GradientButton`, `AppText`, `LoadingState`, `ErrorState`, `EmptyState`.
  - mẫu layout Stack có chặn đăng nhập: `src/app/account/_layout.tsx`.
- **Chưa có:** thư viện chụp/chọn ảnh. `package.json` chưa có `expo-image-picker`; spec `fe-progress-gallery` cũng định thêm thư viện này nhưng chưa merge.

## 2. Phạm vi

### 2.1. Màn hình (theo `frontend-standards.md` §8.3, dòng "Khám phá")

| Màn hình / thành phần (file trong `src/screens/`) | Route (`src/app/`) | Ảnh mẫu (`docs/ui-refs/home-workout/`) | Endpoint backend (qua `api`, base `/api/v1`) và quyền |
|---|---|---|---|
| Ô lối vào `equipment-scanner/ScanEntryTile.tsx`, gắn ở đầu tab Khám phá | `(tabs)/explore.tsx` → `/explore` (đã có, không sửa) | `03-home-custom-recommended.jpg` (banner gradient), `06-explore-search.jpg` (vị trí trên tab) | `GET /auth/me` qua `useMe` (hiện khi có `ai:use`) |
| Màn quét `equipment-scanner/ScanScreen.tsx`, được tách component con trong `equipment-scanner/` | `equipment-scanner/index.tsx` → `/equipment-scanner` | `08-plan-detail.jpg` (`GradientButton`, thẻ nội dung), `02-home-body-focus.jpg` và `04-home-stretch-goals.jpg` (`ListItem` trong thẻ trắng) | `POST /ai/equipment-scans` (`ai:use`). `GET /workout-sessions?status=in_progress&limit=1`, `POST /workout-sessions`, `POST /workout-sessions/{id}/exercises` (`workout:manage_own`), **chỉ** qua hàm của `src/services/workout.ts` |

- Route trong `src/app/` chỉ là file mỏng `export { default } from '@/screens/equipment-scanner/ScanScreen'` (`frontend-standards.md` §2).
- Thêm `src/app/equipment-scanner/_layout.tsx` giống hệt `src/app/account/_layout.tsx`: Stack `headerShown: false`, chuyển về `/login` khi `AUTH_REQUIRED && status === 'signedOut'`.

### 2.2. Luồng bắt buộc

**Quyền** (doc 04 §7 ý 7). Chỉ dựa vào `me.permissions` của `useMe()`, kiểm bằng `hasPermission`:
- `ScanEntryTile`: thiếu `ai:use` hoặc `me` chưa có thì render `null`.
- `ScanScreen` bọc trong `MeStates`: `useMe` đang tải thì hiện `LoadingState`; lỗi thì hiện `ErrorState` kèm "Thử lại".
  - Thiếu `ai:use`: hiện `EmptyState` "Bạn không có quyền dùng tính năng nhận diện thiết bị". Không có nút chụp/chọn ảnh, KHÔNG gọi hàm nào của `expo-image-picker` hay `createEquipmentScan`.
  - Thiếu `workout:manage_own`: không hiện nút "Thêm … vào buổi tập", KHÔNG gọi hàm nào của `src/services/workout.ts`.

**Ô lối vào** (`ScanEntryTile`):
- Là một `Pressable` với `accessibilityRole="button"` và `accessibilityLabel="Quét thiết bị"`.
- Nội dung: tiêu đề "Quét thiết bị", dòng phụ "Chụp máy tập để biết cách dùng và bài tập phù hợp", icon `scan-outline` (trang trí, ẩn khỏi trình đọc màn hình).
- Bấm thì gọi `router.push('/equipment-scanner')`.
- Gắn vào `src/screens/exercise-wiki/ExerciseFilters.tsx` (mục 2.5): render `<ScanEntryTile />` là phần tử **đầu tiên** của header, trước `SearchBar`.

**Màn quét** (`ScanScreen`). Dùng `Screen scroll={false}` và một `FlatList` (`testID="scan-screen-list"`). Phần trên nằm trong `ListHeaderComponent`. `data` là `result.suggested_exercises` khi có kết quả và `is_confident === true`, còn lại là `[]`. `keyExtractor` là `String(exercise_id)`. Thứ tự từ trên xuống:
1. Nút quay lại chỉ có icon (`accessibilityLabel="Quay lại"`, gọi `router.back()`) và `ScreenHeader` "Quét thiết bị".
2. **Khung quét** có kích thước cố định (tỉ lệ 4:3, bo `hero`):
   - Chưa có ảnh: icon `scan-outline` và chữ "Hướng camera vào toàn bộ máy tập, đủ sáng và không bị che".
   - Đã có ảnh: khung là `View` có `accessibilityLabel="Ảnh thiết bị đã chụp"`, bên trong là `Image` của `expo-image` với `source={{ uri: asset.uri }}`.
3. Hai nút: `GradientButton` "Chụp ảnh" và `GradientButton variant="white"` "Chọn từ thư viện". Hai nút luôn hiện (trừ khi thiếu quyền) và `disabled` trong lúc đang nhận diện.
4. Dòng thông báo chọn ảnh (khi có): lỗi quyền camera hoặc lỗi ảnh của `toScanUpload`. Màu `flame`, kèm icon `alert-circle`.
5. Vùng trạng thái của lần quét (mục "4 trạng thái" bên dưới).

**Chụp ảnh / chọn ảnh** (`PICKER_OPTIONS = { mediaTypes: ['images'], quality: 0.8, exif: false }`):
- "Chụp ảnh":
  - Gọi `requestCameraPermissionsAsync()`.
  - Nếu `granted !== true`: hiện "Cần quyền truy cập camera để chụp ảnh. Bạn có thể chọn ảnh từ thư viện" và KHÔNG gọi `launchCameraAsync`.
  - Ngược lại gọi `launchCameraAsync(PICKER_OPTIONS)`.
- "Chọn từ thư viện": gọi `launchImageLibraryAsync(PICKER_OPTIONS)`. KHÔNG xin quyền camera.
- Kết quả có `canceled === true` hoặc `assets` rỗng/null: giữ nguyên trạng thái hiện tại, không gọi API.
- Với `assets[0]`, gọi `toScanUpload(asset)`:
  - `ok: false`: hiện `error` ở dòng thông báo, không gọi API, giữ nguyên kết quả trước đó (nếu có);
  - `ok: true`: xoá dòng thông báo, lưu `asset` để xem trước, rồi gọi ngay `scan.mutate(file)` (`useEquipmentScan`).
- Mỗi lần chọn ảnh mới, thông báo "Đã thêm…" và lỗi thêm bài của lần trước đều được xoá.

**4 trạng thái của lần quét** (dữ liệu chính là `POST /ai/equipment-scans`):
- **Rỗng** (chưa quét lần nào): chỉ có khung quét và hai nút.
- **Đang tải** (`scan.isPending`): `LoadingState label="Đang nhận diện thiết bị..."`. Hai nút bị `disabled`, nên không gửi được lần hai.
- **Lỗi**: `ErrorState` với `scanErrorMessage(err)` và nút "Thử lại". Bấm "Thử lại" thì gửi lại **đúng file** vừa gửi. Ảnh xem trước vẫn hiện.
- **Có dữ liệu** (`EquipmentScan`):
  - `predicted_equipment_id === null`: `EmptyState` "Không nhận diện được thiết bị", dòng phụ "Hãy chụp lại rõ hơn: đủ sáng, thấy toàn bộ máy". Không có mục "Thiết bị nhận diện".
  - Ngược lại, một thẻ `surface` gồm:
    - tiêu đề mục "Thiết bị nhận diện";
    - `predicted_equipment_name` (`itemTitle`);
    - `confidenceLabel(confidence)` (`meta`);
    - khi `is_confident === false`: icon `alert-circle` cùng dòng "Kết quả chưa chắc chắn" (màu `flame`), và dòng "Chụp lại gần hơn, đủ sáng để nhận gợi ý bài tập";
    - khi `predictions.length > 1`: tiêu đề nhỏ "Khả năng khác", mỗi phần tử `predictions.slice(1)` một dòng `predictionLine(p)`, theo thứ tự server trả.
  - Khi `is_confident === true`: `SectionHeader` "Bài tập gợi ý".
    - `suggested_exercises` rỗng: `ListEmptyComponent` hiện "Chưa có bài tập cho thiết bị này".
    - Mỗi bài là một dòng (`SuggestionRow`, `React.memo`) gồm:
      - `ListItem`: `title` = `exercise_name`, `difficultyRank` = `difficulty_rank`, `showArrow`, `thumb` = `<MediaThumb size={96} />` không có `uri` (khối dự phòng, mục 6 ý 10). Bấm thì gọi `router.push('/exercises/' + slug)`.
      - Khi có `workout:manage_own`: một `Pressable` `accessibilityRole="button"`, `accessibilityLabel` = `"Thêm " + exercise_name + " vào buổi tập"`, chữ hiển thị "Thêm vào buổi tập", `disabled` và `accessibilityState={{ disabled: true }}` khi `addToWorkout.isPending`.
  - Thứ tự `predictions` và `suggested_exercises` giữ nguyên như server trả. Client KHÔNG sắp lại và KHÔNG tự tính ngưỡng tin cậy (chỉ đọc `is_confident`).

**Thêm vào buổi tập** (`useAddToWorkout`, là `useMutation` với `mutationFn: (exercise: SuggestedExercise) => addExerciseToWorkout(exercise.exercise_id)`):
- Trong lúc chờ, mọi nút "Thêm … vào buổi tập" bị `disabled`, nên chỉ có một request.
- Khi xong, dù thành công hay lỗi (`onSettled`), gọi `queryClient.invalidateQueries({ queryKey: ['workout-sessions'] })`.
- Thành công: trên danh sách gợi ý hiện dòng "Đã thêm {exercise_name} vào buổi tập" và `GradientButton` "Mở buổi tập". Bấm nút này thì gọi `router.push('/workout/session/' + sessionId)`.
- Lỗi: hiện `addErrorMessage(err)` ở cùng vị trí. Nút thêm bấm lại được.

### 2.3. Service, kiểu, hook, hàm thuần (tên cố định để test mock thống nhất)

| Hàm | File | Gọi | Trả về |
|---|---|---|---|
| `createEquipmentScan(file: ScanUploadFile)` | `src/services/equipment-scanner.ts` | Tạo `new FormData()`, gọi `form.append('image', file)` **đúng một lần** (ép kiểu qua `unknown`, không dùng `any`), rồi `api.post('/ai/equipment-scans', form, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 })` | `EquipmentScan` (`res.data`) |

Hàm này trả `res.data`, không đọc `.data.data` (`Claude_api_respone.md` §1).

**Kiểu** (`src/types/equipment-scanner.ts`). Giữ snake_case, khớp `backend/app/schemas/equipment_scan.py`. `id` là `string` (UUID); `*_equipment_id`, `equipment_id`, `exercise_id`, `difficulty_rank`, `latency_ms` là `number` (hoặc `null` khi schema cho phép); `scanned_at` là chuỗi ISO:
- `ScanFeedback` = `'correct' | 'incorrect'` (`app/models/enums.py`).
- `EquipmentPrediction`: `equipment_id`, `equipment_code`, `equipment_name`, `confidence`.
- `SuggestedExercise`: `exercise_id`, `slug`, `exercise_name`, `difficulty_rank`.
- `EquipmentScan`:
  - `id`, `model_name`, `model_version`, `latency_ms` (`number | null`), `scanned_at`;
  - `predicted_equipment_id`, `predicted_equipment_code`, `predicted_equipment_name`, `confidence` (đều `| null`);
  - `is_confident` (`boolean`), `feedback` (`ScanFeedback | null`), `corrected_equipment_id`, `resolved_equipment_id` (`number | null`);
  - `predictions` (`EquipmentPrediction[]`), `suggested_exercises` (`SuggestedExercise[]`).
- `ScanUploadFile`: `{ uri: string; name: string; type: 'image/jpeg' | 'image/png' }`.
- `PickedAsset`: `{ uri: string; mimeType?: string | null; fileName?: string | null; fileSize?: number | null }`. Đây là tập con của `ImagePickerAsset`, để hàm thuần test được.
- `ScanUploadResult` = `{ ok: true; file: ScanUploadFile } | { ok: false; error: string }`.

**Hook** (`src/hooks/equipment-scanner/`):
- `useEquipmentScan()`: `useMutation({ mutationFn: createEquipmentScan })`. Không cache, vì mỗi lần quét là một bản ghi mới.
- `useAddToWorkout()`: như mục 2.2.

**Hàm thuần** (`src/screens/equipment-scanner/scan-utils.ts`). Export `MAX_SCAN_BYTES = 10_485_760`, `PICKER_OPTIONS`, `SCAN_SESSION_NAME = 'Buổi tập hôm nay'`:
- `toScanUpload(asset: PickedAsset): ScanUploadResult`:
  - `type` = `mimeType` viết thường, đổi `image/jpg` thành `image/jpeg`. Không có `mimeType` thì suy ra từ đuôi của `fileName`, không có `fileName` thì từ `uri` (không phân biệt hoa thường): `.jpg`/`.jpeg` → `image/jpeg`, `.png` → `image/png`.
  - `type` không phải `image/jpeg` hay `image/png`: `{ ok: false, error: 'Chỉ hỗ trợ ảnh JPEG hoặc PNG' }`.
  - `fileSize` khác null và lớn hơn `MAX_SCAN_BYTES`: `{ ok: false, error: 'Ảnh vượt quá 10 MB' }`. Không có `fileSize` thì bỏ qua bước này.
  - `name` = `fileName`, hoặc `scan.jpg` / `scan.png` theo `type` khi không có.
- `confidenceLabel(confidence: number | null): string`: `"Độ tin cậy " + formatNumber(confidence * 100, 0) + "%"`; `null` thì trả "Độ tin cậy chưa xác định".
- `predictionLine(p: EquipmentPrediction): string`: `p.equipment_name + " · " + formatNumber(p.confidence * 100, 0) + "%"`.
- `scanErrorMessage(err: unknown): string`, rẽ nhánh theo `getErrorCode`:
  - `validation_error` → "Ảnh không hợp lệ. Hãy chụp lại bằng ảnh JPEG hoặc PNG dưới 10 MB";
  - `service_unavailable` → "Dịch vụ nhận diện đang bận, vui lòng thử lại sau ít phút";
  - `permission_denied` → `PERMISSION_DENIED_MESSAGE`;
  - còn lại → `getErrorMessage(err)` (lỗi mạng ra "Không kết nối được máy chủ").
- `addErrorMessage(err: unknown): string`:
  - `session_not_in_progress`, `workout_session_not_found` → "Buổi tập vừa kết thúc. Hãy bấm thêm lại để tạo buổi mới";
  - `session_already_in_progress` → "Bạn vừa bắt đầu một buổi tập khác. Hãy bấm thêm lại";
  - `exercise_not_found` → "Bài tập này không còn trong thư viện";
  - `permission_denied` → `PERMISSION_DENIED_MESSAGE`;
  - còn lại → `getErrorMessage(err)`.

**Điều phối thêm bài** (`src/screens/equipment-scanner/add-to-workout.ts`): `addExerciseToWorkout(exerciseId: number): Promise<{ sessionId: string; isNewSession: boolean }>`. Các bước chạy tuần tự:
1. `listSessions({ status: 'in_progress', limit: 1 })`.
2. Có `data[0]` thì dùng `data[0].id`. Không có thì gọi `startSession({ name: SCAN_SESSION_NAME })` và dùng `id` trả về (`isNewSession: true`).
3. `addSessionExercise(sessionId, { exercise_id: exerciseId, added_via: 'equipment_scan' })`.
4. Bước nào lỗi thì ném lỗi ra ngay, không chạy bước sau.

### 2.4. Nhãn và thông điệp (test khẳng định đúng các chuỗi này)

- Phần tử bấm được (tên truy cập):
  - "Quét thiết bị", "Quay lại", "Chụp ảnh", "Chọn từ thư viện", "Thử lại", "Mở buổi tập";
  - `"Thêm {exercise_name} vào buổi tập"`;
  - mỗi bài gợi ý: `exercise_name`.
- Khung ảnh: `accessibilityLabel="Ảnh thiết bị đã chụp"`. Trạng thái tải: `LoadingState` với nhãn "Đang nhận diện thiết bị...".
- Chữ cố định:
  - "Hướng camera vào toàn bộ máy tập, đủ sáng và không bị che";
  - "Thiết bị nhận diện", "Khả năng khác", "Bài tập gợi ý";
  - "Kết quả chưa chắc chắn", "Chụp lại gần hơn, đủ sáng để nhận gợi ý bài tập";
  - "Không nhận diện được thiết bị", "Hãy chụp lại rõ hơn: đủ sáng, thấy toàn bộ máy";
  - "Chưa có bài tập cho thiết bị này";
  - "Cần quyền truy cập camera để chụp ảnh. Bạn có thể chọn ảnh từ thư viện";
  - "Bạn không có quyền dùng tính năng nhận diện thiết bị";
  - "Đã thêm {exercise_name} vào buổi tập".
- Các thông điệp lỗi lấy đúng như `scanErrorMessage`, `addErrorMessage` và `toScanUpload` ở mục 2.3.

### 2.5. File được thêm/sửa

- Thêm:
  - `src/screens/equipment-scanner/*`: `ScanScreen.tsx`, `ScanEntryTile.tsx`, component con (vd `ScanFrame.tsx`, `ScanResultCard.tsx`, `SuggestionRow.tsx`), `scan-utils.ts`, `add-to-workout.ts`;
  - `src/services/equipment-scanner.ts`, `src/types/equipment-scanner.ts`, `src/hooks/equipment-scanner/*`;
  - route `src/app/equipment-scanner/_layout.tsx`, `src/app/equipment-scanner/index.tsx`;
  - test `__tests__/fe-scan-*.test.ts(x)`.
- Sửa, **đúng phạm vi ghi ở đây**:
  - `src/screens/exercise-wiki/ExerciseFilters.tsx`: thêm một dòng import `ScanEntryTile` và một dòng `<ScanEntryTile />` làm phần tử đầu tiên trong `View` header. Không đổi gì khác. `__tests__/fe-exercise-wiki-*.test.tsx` phải tiếp tục pass.
  - `src/types/workout.ts`: **chỉ** mở rộng `AddSessionExerciseRequest.added_via` từ `'manual'` thành `'manual' | 'equipment_scan'`, và sửa comment dòng 239 cho đúng. `__tests__/fe-workout-*.test.ts(x)` phải tiếp tục pass.
  - `package.json` và lockfile: **chỉ** để thêm `expo-image-picker` bằng `npx expo install expo-image-picker` (bản khớp Expo SDK 58), và chỉ khi `package.json` chưa có thư viện này. Không thêm hay nâng thư viện nào khác.

## 3. Ngoài phạm vi

- Màn camera trực tiếp có khung quét sống, tự cắt frame hay tự chụp (`expo-camera`) (Q2). Module dùng camera hệ thống qua `expo-image-picker`.
- Lịch sử quét (`GET /ai/equipment-scans`) (Q4). Phản hồi đúng/sai kết quả, vì backend chưa có route và mã 404 chưa được đăng ký (Q5).
- Ảnh hoặc GIF trong danh sách bài gợi ý: `SuggestedExerciseSchema` không có media (Q3). GIF xem ở màn chi tiết bài tập của `fe-exercise-wiki`.
- Nhảy sang tab Khám phá với bộ lọc thiết bị khi kết quả chưa chắc chắn (Q7).
- Khai báo plugin quyền camera của `expo-image-picker` trong `app.json`/`app.config.ts` (Q1).
- Sửa file core (`src/services/api/`, `theme.ts`, `_layout.tsx`, `jest.config.js`, `jest.setup.ts`, `tsconfig.json`, app config). Sửa component chung có sẵn. Sửa file của module khác ngoài 2 chỗ ở mục 2.5.
- Sửa backend hay AI service. Huấn luyện mô hình.
- Kiểm tra giao diện bằng ảnh: agent không nhìn thấy giao diện. Owner mở app trên điện thoại sau khi merge (`frontend-standards.md` §7).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- "Mô tả dự án", mục 7 (bản text: `_shared/mo-ta-du-an.txt`).
- `docs/guides/frontend-standards.md`: toàn bộ; đặc biệt §1 (thư viện), §2 (layout, file core), §3, §4, §5, §6, §8.1–§8.3, §9, §10.
- `docs/ui-refs/home-workout/README.md`. Mở ảnh `03-home-custom-recommended.jpg`, `06-explore-search.jpg`, `08-plan-detail.jpg`, `02-home-body-focus.jpg`, `04-home-stretch-goals.jpg`.
- `AGENT_RESOURCES.md` §0 (không bịa số liệu), §1 (ảnh/GIF bài tập lấy từ backend), §3.1. Module không đặt số set/rep mặc định nào.
- `docs/architecture/Claude_api_respone.md` §1, §3, §4, §10 (`validation_error`, `service_unavailable`, `permission_denied`, `internal_error`) và §10.3 (`workout_session_not_found`, `exercise_not_found`, `session_already_in_progress`, `session_not_in_progress`). `docs/architecture/04-auth-strategy.md` §7 ý 7.
- Spec `docs/features/equipment-recognition.md`: §2, §6 ý 3 (JPEG/PNG, 1 byte – 10 MiB), ý 7 (ngưỡng `is_confident`), ý 9; Q1, Q6, Q10.
- Spec `docs/features/fe-exercise-wiki.md` (§2.2 cấu trúc tab Khám phá, §5 quy ước test). Spec `docs/features/fe-workout.md` (§2.3 `services/workout.ts`, query key `['workout-sessions', …]`, route `/workout/session/{id}`). Spec `docs/features/fe-progress-gallery.md` (§5 mẫu mock `expo-image-picker` và `FormData`, §6 ý 1, ý 4).
- Schema và endpoint backend thật: `backend/app/schemas/equipment_scan.py`, `backend/app/api/v1/endpoints/equipment_scans.py`, `backend/app/schemas/workout.py` (`CreateWorkoutSessionRequest.name` ≤ 150, `AddSessionExerciseRequest`), `backend/app/models/enums.py` (`AddedVia`, `ScanFeedback`).
- Seed: `database/postgresql/seeds/01_rbac.sql` (role `user` có `ai:use`, `workout:manage_own`); `02_reference.sql` (`cable_crossover` "Máy kéo cáp đôi", `lat_pulldown_machine` "Máy kéo xô", `seated_row_machine` "Máy kéo cáp ngồi"); `03_exercises.sql` (`cable-chest-fly` "Ép ngực với cáp", `face-pull` "Face Pull", `cable-triceps-pushdown` "Kéo cáp tay sau").
- Code: `src/screens/exercise-wiki/ExploreScreen.tsx`, `ExerciseFilters.tsx`, `wiki-utils.ts`; `src/services/workout.ts`; `src/types/workout.ts`; `src/components/common/*` (đặc biệt `GradientButton`, `ListItem`, `MediaThumb`, `StateViews`); `src/screens/profile/MeStates.tsx`; `__tests__/fe-exercise-wiki-explore.test.tsx` (mẫu mock `expo-router`, `QueryClient`, `useSession`).

**Giao diện** (agent mở ảnh để đối chiếu; không viết TC kiểu "giống ảnh"):
- `ScanEntryTile` (ảnh 03, đặt ở đầu tab như §8.3 và ảnh 06):
  - thẻ `heroGradient` bo `card`, chữ `onPrimary`, tiêu đề `itemTitle`, dòng phụ `meta`;
  - bên phải là ô tròn trắng mờ chứa icon `scan-outline`;
  - cao ≥ 44 pt, có phản hồi khi nhấn (độ mờ) mà không xê dịch bố cục.
- Màn quét:
  - nền `background`, lề 16, giữa các mục 32; `ScreenHeader` "Quét thiết bị" (`display`);
  - khung quét bo `hero` 24, nền `surfaceMuted`, viền nét đứt 2 px `primary` khi chưa có ảnh, kích thước cố định để bố cục không nhảy;
  - hai nút xếp dọc trong tầm ngón cái: "Chụp ảnh" là `GradientButton` (ảnh 08), "Chọn từ thư viện" là biến thể `white`.
- Thẻ kết quả: `surface` bo `card`, tên thiết bị `title`. Cảnh báo "Kết quả chưa chắc chắn" có **icon kèm chữ**, không chỉ đổi màu (§10.1).
- Bài gợi ý: `ListItem` trong thẻ trắng lớn như ảnh 04, tia sét độ khó như ảnh 02. Nút "Thêm vào buổi tập" là viên `pill` nền `primarySoft` chữ `primary`, cao ≥ 44 pt, cách `ListItem` ≥ 8.
- Quy tắc UI/UX §10 áp dụng:
  - danh sách gợi ý nằm trong `FlatList` (không `ScrollView` kèm `.map()`), item `React.memo`, style trong `StyleSheet.create`;
  - ảnh xem trước dùng `expo-image` trong khung kích thước cố định;
  - nút đang xử lý bị `disabled`; `LoadingState` giữ chỗ;
  - lỗi tiếng Việt kèm cách xử lý; thêm bài thành công có phản hồi ("Đã thêm …");
  - vùng an toàn qua `Screen`; icon trang trí ẩn khỏi trình đọc màn hình;
  - nút "Quay lại" chỉ có icon nên phải có `accessibilityLabel`;
  - không có thao tác phá huỷ nên không cần hộp xác nhận.
- Màu và kích thước chỉ lấy từ `theme.ts`; có chế độ tối qua `useTheme()`. Không dùng logo, ảnh người mẫu hay quảng cáo của app mẫu.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test jest có ID ở đầu tên (`it('FESCAN-01 …')`) và mọi test đó pass.

**Quy ước chung:**
- Không gọi backend thật.
  - Test màn hình dùng `jest.mock('@/services/equipment-scanner')`, `jest.mock('@/services/workout')`, `jest.mock('@/services/auth')` (`getMe`).
  - FESCAN-05 dùng thêm `jest.mock('@/services/exercise-wiki')`.
  - Riêng FESCAN-03 kiểm tầng service bằng `jest.spyOn(api, 'post')` (`api` từ `@/services/api/client`) và `jest.spyOn(FormData.prototype, 'append')`.
- Mock trong **file test** (`jest.setup.ts` là file core, không sửa):
  - `jest.mock('expo-image-picker', () => ({ requestCameraPermissionsAsync: jest.fn(), launchCameraAsync: jest.fn(), launchImageLibraryAsync: jest.fn() }))`;
  - `jest.mock('expo-image', …)`: `Image` render một `View` có `testID={'image:' + source.uri}`.
- `jest.mock('expo-router', …)` cung cấp `router.push`, `router.replace`, `router.back` (`jest.fn`), `useLocalSearchParams` (`{}`), `Redirect`.
- Mỗi test bọc trong `QueryClientProvider` với `new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })` và đặt `useSession.setState({ status: 'signedIn', user: … })`. `jest.setTimeout(20_000)`. Cần kiểm `invalidateQueries` thì dùng `jest.spyOn(queryClient, 'invalidateQueries')`.
- Lỗi API giả là `AxiosError` có `response = { status, data: { error: { code, message, details, request_id } } }`. Lỗi mạng là `AxiosError` không có `response`.
- Bấm qua `getByRole('button', { name })` hoặc `getByLabelText(<nhãn>)`. "Promise tự điều khiển" là promise mà test tự resolve hoặc reject.
- **Dữ liệu giả** (theo seed; ID danh mục là IDENTITY nên số dưới đây là giá trị giả cố định):
  - **me demo**: `id "5eed0000-0000-4000-8000-000000000003"`, `display_name "An"`, `unit_system "metric"`, `roles ["user"]`, `permissions ["exercise:read","equipment:read","muscle_group:read","plan_template:read","workout:manage_own","body_metric:manage_own","ai:use"]`.
  - **me noai**: như demo nhưng bỏ `"ai:use"`. **me nowork**: như demo nhưng bỏ `"workout:manage_own"`.
  - **ASSET-JPG**: `{ uri "file:///cache/scan.jpg", mimeType "image/jpeg", fileName "scan.jpg", fileSize 2000000, width 1200, height 1600 }`. **FILE-JPG** = `{ uri: "file:///cache/scan.jpg", name: "scan.jpg", type: "image/jpeg" }`.
  - **SCAN-OK**:
    - `{ id "0b7f3c2e-5d1a-4c3b-9e8f-1a2b3c4d5e6f", model_name "yolov8_cls_gym", model_version "1.0.0", latency_ms 180, scanned_at "2026-11-29T03:20:41Z" }`;
    - `predicted_equipment_id 15`, `predicted_equipment_code "cable_crossover"`, `predicted_equipment_name "Máy kéo cáp đôi"`, `confidence 0.9234`, `is_confident true`, `feedback null`, `corrected_equipment_id null`, `resolved_equipment_id 15`;
    - `predictions [{15,"cable_crossover","Máy kéo cáp đôi",0.9234}, {14,"lat_pulldown_machine","Máy kéo xô",0.0512}, {16,"seated_row_machine","Máy kéo cáp ngồi",0.0154}]` (dạng `{equipment_id, equipment_code, equipment_name, confidence}`);
    - `suggested_exercises [{12,"cable-chest-fly","Ép ngực với cáp",1}, {5,"face-pull","Face Pull",1}, {20,"cable-triceps-pushdown","Kéo cáp tay sau",1}]` (dạng `{exercise_id, slug, exercise_name, difficulty_rank}`).
  - **SCAN-LOW**: như SCAN-OK nhưng `confidence 0.55`, `is_confident false`, `predictions [{15,…,"Máy kéo cáp đôi",0.55}, {14,…,"Máy kéo xô",0.3}]`, `suggested_exercises []`.
  - **SCAN-NONE**: như SCAN-OK nhưng `predicted_equipment_id/code/name`, `confidence`, `resolved_equipment_id` đều `null`, `is_confident false`, `predictions []`, `suggested_exercises []`.
  - **SCAN-NOSUG**: như SCAN-OK nhưng `suggested_exercises []`.
  - **SESSION-IP**: `WorkoutSessionSummary` `{ id "ws-1", name "Đẩy ngực tối thứ Ba", status "in_progress", … }`. **SESSION-NEW**: `WorkoutSession` `{ id "ws-new", name "Buổi tập hôm nay", status "in_progress", exercises [], … }`.
  - **SE**: `{ id "se-1", exercise { id 12, slug "cable-chest-fly", name "Ép ngực với cáp", supports_ai_tracking false }, order_no 1, added_via "equipment_scan", notes null, sets [] }`.
  - Trang rỗng: `{ data: [], pagination: { next_cursor: null, has_more: false } }`.
  - "Màn có kết quả X": `getMe` trả me demo, `launchImageLibraryAsync` trả `{ canceled: false, assets: [ASSET-JPG] }`, `createEquipmentScan` trả X, đã bấm "Chọn từ thư viện" và chờ kết quả hiện ra.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FESCAN-01 | `toScanUpload`, `MAX_SCAN_BYTES`, `PICKER_OPTIONS` (`scan-utils.ts`) | Gọi với: (a) ASSET-JPG; (b) `{ uri "file:///cache/b.png", mimeType null, fileName null }`; (c) `{ uri "file:///x/IMG.JPG", mimeType "image/jpg", fileName "IMG.JPG" }`; (d) `{ uri "file:///IMG_1.heic", mimeType "image/heic", fileName "IMG_1.heic", fileSize 3000000 }`; (e) `{ uri "file:///x", mimeType null, fileName null }`; (f) ASSET-JPG với `fileSize 10485761`; (g) ASSET-JPG với `fileSize 10485760`; (h) ASSET-JPG với `fileSize` `undefined` | (a) `toEqual({ ok: true, file: FILE-JPG })`. (b) `{ ok: true, file: { uri: "file:///cache/b.png", name: "scan.png", type: "image/png" } }`. (c) `{ ok: true, file: { uri: "file:///x/IMG.JPG", name: "IMG.JPG", type: "image/jpeg" } }`. (d), (e) `{ ok: false, error: "Chỉ hỗ trợ ảnh JPEG hoặc PNG" }`. (f) `{ ok: false, error: "Ảnh vượt quá 10 MB" }`. (g), (h) `ok: true`. `MAX_SCAN_BYTES === 10485760`. `PICKER_OPTIONS` `toEqual({ mediaTypes: ["images"], quality: 0.8, exif: false })` |
| FESCAN-02 | `confidenceLabel`, `predictionLine`, `scanErrorMessage`, `addErrorMessage`, `SCAN_SESSION_NAME` | `confidenceLabel(0.9234)`, `(0.0154)`, `(1)`, `(0)`, `(null)`. `predictionLine({14,"lat_pulldown_machine","Máy kéo xô",0.0512})`. `scanErrorMessage` với: 422 `validation_error`; 503 `service_unavailable`; 403 `permission_denied`; lỗi mạng; 500 `internal_error` với `message "Lỗi hệ thống"`; `new Error("x")`. `addErrorMessage` với: 409 `session_not_in_progress`; 404 `workout_session_not_found`; 409 `session_already_in_progress`; 404 `exercise_not_found`; 403 `permission_denied`; lỗi mạng; 422 `validation_error` với `message "Dữ liệu gửi lên không hợp lệ"` | `"Độ tin cậy 92%"`, `"Độ tin cậy 2%"`, `"Độ tin cậy 100%"`, `"Độ tin cậy 0%"`, `"Độ tin cậy chưa xác định"`. `"Máy kéo xô · 5%"`. `scanErrorMessage` lần lượt: "Ảnh không hợp lệ. Hãy chụp lại bằng ảnh JPEG hoặc PNG dưới 10 MB"; "Dịch vụ nhận diện đang bận, vui lòng thử lại sau ít phút"; "Bạn không có quyền thực hiện thao tác này"; "Không kết nối được máy chủ"; "Lỗi hệ thống"; "Đã có lỗi, vui lòng thử lại". `addErrorMessage` lần lượt: "Buổi tập vừa kết thúc. Hãy bấm thêm lại để tạo buổi mới" (2 ca đầu); "Bạn vừa bắt đầu một buổi tập khác. Hãy bấm thêm lại"; "Bài tập này không còn trong thư viện"; "Bạn không có quyền thực hiện thao tác này"; "Không kết nối được máy chủ"; "Dữ liệu gửi lên không hợp lệ". `SCAN_SESSION_NAME === "Buổi tập hôm nay"` |
| FESCAN-03 | `createEquipmentScan` (`src/services/equipment-scanner.ts`) | `jest.spyOn(api, "post")` trả `{ data: SCAN-OK }`; `jest.spyOn(FormData.prototype, "append")`. Gọi `createEquipmentScan(FILE-JPG)` | `append` được gọi đúng 1 lần, với `("image", FILE-JPG)`. `api.post` được gọi đúng 1 lần với `("/ai/equipment-scans", <instance FormData>, { headers: { "Content-Type": "multipart/form-data" }, timeout: 60000 })`. Kết quả `toEqual(SCAN-OK)` (không `.data.data`) |
| FESCAN-04 | `addExerciseToWorkout` (`add-to-workout.ts`, mock `@/services/workout`) | (a) `listSessions` trả `{ data: [SESSION-IP], pagination: { next_cursor: null, has_more: false } }`, `addSessionExercise` trả SE; gọi `addExerciseToWorkout(12)`. (b) `listSessions` trả trang rỗng, `startSession` trả SESSION-NEW, `addSessionExercise` trả SE. (c) Như (a) nhưng `addSessionExercise` reject 409 `session_not_in_progress`. (d) `listSessions` reject lỗi mạng. (e) Như (b) nhưng `startSession` reject 409 `session_already_in_progress` | (a) `listSessions` được gọi với đúng `{ status: "in_progress", limit: 1 }`; `startSession` không được gọi; `addSessionExercise` được gọi đúng 1 lần với `("ws-1", { exercise_id: 12, added_via: "equipment_scan" })`; kết quả `toEqual({ sessionId: "ws-1", isNewSession: false })`. (b) `startSession` được gọi với đúng `{ name: "Buổi tập hôm nay" }`, và gọi **sau** `listSessions`; `addSessionExercise` được gọi với `("ws-new", { exercise_id: 12, added_via: "equipment_scan" })`; kết quả `{ sessionId: "ws-new", isNewSession: true }`. (c) promise reject đúng lỗi đó. (d) reject; `startSession` và `addSessionExercise` không được gọi. (e) reject; `addSessionExercise` không được gọi |
| FESCAN-05 | Ô "Quét thiết bị" trên tab Khám phá (`ExploreScreen` + `ScanEntryTile`) | `@/services/exercise-wiki` mock trả dữ liệu như FEWIKI-05 (`searchExercises` một trang 1 bài, `listMuscleGroups`, `listEquipment` trang rỗng). (a) `getMe` trả me demo; bấm "Quét thiết bị". (b) `getMe` trả me noai | (a) Có `getByRole("button", { name: "Quét thiết bị" })` và chữ "Chụp máy tập để biết cách dùng và bài tập phù hợp"; bấm thì `router.push` được gọi đúng 1 lần với `"/equipment-scanner"`. `getByLabelText("Ô tìm kiếm")` vẫn có; `searchExercises` được gọi. (b) `queryByLabelText("Quét thiết bị")` là `null`; `searchExercises` vẫn được gọi. Các file `__tests__/fe-exercise-wiki-*.test.tsx` vẫn pass |
| FESCAN-06 | Màn quét: quyền, trạng thái `me`, nút quay lại (`ScanScreen`) | (a) `getMe` không bao giờ resolve. (b) `getMe` lần 1 reject lỗi mạng, lần 2 trả me demo; bấm "Thử lại". (c) `getMe` trả me noai. (d) `getMe` trả me demo; bấm "Quay lại" | (a) Có `getByLabelText("Đang tải...")`. (b) Hiện "Không kết nối được máy chủ"; sau khi bấm thì `getMe` được gọi 2 lần và có button "Chụp ảnh". (c) Hiện "Bạn không có quyền dùng tính năng nhận diện thiết bị"; `queryByLabelText("Chụp ảnh")` và `queryByLabelText("Chọn từ thư viện")` là `null`; `requestCameraPermissionsAsync`, `launchCameraAsync`, `launchImageLibraryAsync`, `createEquipmentScan` đều không được gọi. (d) `router.back` được gọi 1 lần |
| FESCAN-07 | Màn quét: trạng thái rỗng và chụp bằng camera | `getMe` trả me demo. (a) Không thao tác. (b) `requestCameraPermissionsAsync` trả `{ granted: false }`; bấm "Chụp ảnh". (c) Trả `{ granted: true }`, `launchCameraAsync` trả `{ canceled: true, assets: null }`; bấm "Chụp ảnh". (d) `launchCameraAsync` trả `{ canceled: false, assets: [] }`; bấm "Chụp ảnh" | (a) Hiện "Hướng camera vào toàn bộ máy tập, đủ sáng và không bị che"; có button "Chụp ảnh" và "Chọn từ thư viện", cả hai **không** disabled; `queryByLabelText("Ảnh thiết bị đã chụp")` là `null`; `queryByText("Thiết bị nhận diện")` là `null`. (b) Hiện "Cần quyền truy cập camera để chụp ảnh. Bạn có thể chọn ảnh từ thư viện"; `launchCameraAsync` không được gọi. (c) `launchCameraAsync` được gọi đúng 1 lần với `{ mediaTypes: ["images"], quality: 0.8, exif: false }`. (c), (d): `createEquipmentScan` không được gọi; không có "Ảnh thiết bị đã chụp" |
| FESCAN-08 | Màn quét: chọn từ thư viện, ảnh không hợp lệ | `getMe` trả me demo. `launchImageLibraryAsync` lần lượt trả `assets: [{ uri "file:///IMG_1.heic", mimeType "image/heic", fileName "IMG_1.heic", fileSize 3000000 }]`, rồi `assets: [{ ...ASSET-JPG, fileSize: 10485761 }]`; mỗi lần bấm "Chọn từ thư viện" | `requestCameraPermissionsAsync` không được gọi. `launchImageLibraryAsync` được gọi với `{ mediaTypes: ["images"], quality: 0.8, exif: false }`. Lần lượt hiện "Chỉ hỗ trợ ảnh JPEG hoặc PNG" và "Ảnh vượt quá 10 MB". `createEquipmentScan` không được gọi; không có "Ảnh thiết bị đã chụp" |
| FESCAN-09 | Màn quét: đang nhận diện (gửi ảnh) | `getMe` trả me demo; `requestCameraPermissionsAsync` trả `{ granted: true }`; `launchCameraAsync` trả `{ canceled: false, assets: [ASSET-JPG] }`; `createEquipmentScan` trả promise tự điều khiển. Bấm "Chụp ảnh"; khi còn chờ thì bấm "Chụp ảnh" và "Chọn từ thư viện" thêm lần nữa; rồi resolve SCAN-OK | Trong lúc chờ: `createEquipmentScan` được gọi đúng 1 lần, với đúng `FILE-JPG`; có `getByLabelText("Ảnh thiết bị đã chụp")` và `getByTestId("image:file:///cache/scan.jpg")`; có `getByLabelText("Đang nhận diện thiết bị...")`; button "Chụp ảnh" và "Chọn từ thư viện" đều `toBeDisabled()`; `launchCameraAsync` chỉ được gọi 1 lần, `launchImageLibraryAsync` không được gọi. Sau khi resolve: hiện "Máy kéo cáp đôi"; hai nút hết disabled; `queryByLabelText("Đang nhận diện thiết bị...")` là `null` |
| FESCAN-10 | Màn quét: kết quả đủ tin cậy và gợi ý | Màn có kết quả SCAN-OK. Bấm "Ép ngực với cáp" | Hiện "Thiết bị nhận diện", "Máy kéo cáp đôi", "Độ tin cậy 92%", "Khả năng khác", "Máy kéo xô · 5%", "Máy kéo cáp ngồi · 2%"; `queryByText("Máy kéo cáp đôi · 92%")` là `null`; `queryByText("Kết quả chưa chắc chắn")` là `null`. Hiện "Bài tập gợi ý" và "Ép ngực với cáp", "Face Pull", "Kéo cáp tay sau" đúng thứ tự đó trong cây render. `getAllByLabelText("Độ khó 1/3")` dài 3. Có đúng 3 button có tên khớp `/^Thêm .* vào buổi tập$/`, gồm "Thêm Ép ngực với cáp vào buổi tập". Bấm thì `router.push` được gọi với `"/exercises/cable-chest-fly"`. `listSessions` chưa được gọi |
| FESCAN-11 | Màn quét: kết quả chưa đủ tin cậy | Màn có kết quả SCAN-LOW | Hiện "Máy kéo cáp đôi", "Độ tin cậy 55%", "Kết quả chưa chắc chắn", "Chụp lại gần hơn, đủ sáng để nhận gợi ý bài tập", "Khả năng khác", "Máy kéo xô · 30%". `queryByText("Bài tập gợi ý")` và `queryByText("Chưa có bài tập cho thiết bị này")` là `null`. Không có button tên khớp `/vào buổi tập$/` |
| FESCAN-12 | Màn quét: không nhận diện được / thiết bị chưa có bài | (a) Màn có kết quả SCAN-NONE. (b) Màn có kết quả SCAN-NOSUG. (c) Như (a), rồi `createEquipmentScan` trả SCAN-OK; bấm "Chọn từ thư viện" lần nữa | (a) Hiện "Không nhận diện được thiết bị" và "Hãy chụp lại rõ hơn: đủ sáng, thấy toàn bộ máy"; `queryByText("Thiết bị nhận diện")` và `queryByText("Khả năng khác")` là `null`; button "Chụp ảnh" vẫn có và không disabled. (b) Hiện "Máy kéo cáp đôi", "Bài tập gợi ý", "Chưa có bài tập cho thiết bị này". (c) `createEquipmentScan` được gọi 2 lần; hiện "Ép ngực với cáp"; "Không nhận diện được thiết bị" biến mất |
| FESCAN-13 | Màn quét: lỗi khi nhận diện và thử lại | `getMe` trả me demo, thư viện trả ASSET-JPG. `createEquipmentScan` lần đầu reject lần lượt: (1) 422 `validation_error`, `details [{ field: "image", message: "x", code: "value_error" }]`; (2) 503 `service_unavailable`, `details []`; (3) 403 `permission_denied`; (4) lỗi mạng; (5) 500 `internal_error` với `message "Lỗi hệ thống"`. Ca (2): lần gọi thứ hai trả SCAN-OK; bấm "Thử lại" | Lần lượt hiện: (1) "Ảnh không hợp lệ. Hãy chụp lại bằng ảnh JPEG hoặc PNG dưới 10 MB"; (2) "Dịch vụ nhận diện đang bận, vui lòng thử lại sau ít phút"; (3) "Bạn không có quyền thực hiện thao tác này"; (4) "Không kết nối được máy chủ"; (5) "Lỗi hệ thống". Mọi ca có button "Thử lại"; `getByLabelText("Ảnh thiết bị đã chụp")` vẫn có; `queryByText("Thiết bị nhận diện")` là `null`. Ca (2) sau khi bấm "Thử lại": `createEquipmentScan` được gọi lần 2 với đúng `FILE-JPG`; `launchImageLibraryAsync` vẫn chỉ được gọi 1 lần; hiện "Máy kéo cáp đôi" |
| FESCAN-14 | Thêm vào buổi tập đang dở | Màn có kết quả SCAN-OK; spy `invalidateQueries`. `listSessions` trả `{ data: [SESSION-IP], … }`; `addSessionExercise` trả promise tự điều khiển. Bấm "Thêm Ép ngực với cáp vào buổi tập"; khi còn chờ thì bấm lại nút đó và bấm "Thêm Face Pull vào buổi tập"; rồi resolve SE; bấm "Mở buổi tập" | Trong lúc chờ: cả 3 button "Thêm … vào buổi tập" `toBeDisabled()`; `addSessionExercise` được gọi đúng 1 lần với `("ws-1", { exercise_id: 12, added_via: "equipment_scan" })`; `startSession` không được gọi. Sau khi resolve: `invalidateQueries` được gọi với `{ queryKey: ["workout-sessions"] }`; hiện "Đã thêm Ép ngực với cáp vào buổi tập"; các button "Thêm …" hết disabled. Bấm "Mở buổi tập" thì `router.push` được gọi với `"/workout/session/ws-1"` |
| FESCAN-15 | Thêm vào buổi tập khi chưa có buổi | Màn có kết quả SCAN-OK. `listSessions` trả trang rỗng, `startSession` trả SESSION-NEW, `addSessionExercise` trả `{ ...SE, exercise: { id 20, slug "cable-triceps-pushdown", name "Kéo cáp tay sau", supports_ai_tracking false } }`. Bấm "Thêm Kéo cáp tay sau vào buổi tập", rồi bấm "Mở buổi tập" | `startSession` được gọi đúng 1 lần với `{ name: "Buổi tập hôm nay" }`; `addSessionExercise` được gọi với `("ws-new", { exercise_id: 20, added_via: "equipment_scan" })`. Hiện "Đã thêm Kéo cáp tay sau vào buổi tập". `router.push` được gọi với `"/workout/session/ws-new"` |
| FESCAN-16 | Thêm vào buổi tập: lỗi và thiếu quyền | Màn có kết quả SCAN-OK; spy `invalidateQueries`. (a) `listSessions` trả `[SESSION-IP]`; `addSessionExercise` lần 1 reject 409 `session_not_in_progress`, lần 2 trả SE; bấm "Thêm Face Pull vào buổi tập" 2 lần (chờ lỗi hiện giữa hai lần). (b) `addSessionExercise` reject 404 `exercise_not_found`. (c) `listSessions` trả trang rỗng, `startSession` trả SESSION-NEW, `addSessionExercise` reject lỗi mạng. (d) `getMe` trả me nowork | (a) Sau lần 1: hiện "Buổi tập vừa kết thúc. Hãy bấm thêm lại để tạo buổi mới"; button không disabled; `invalidateQueries` được gọi với `{ queryKey: ["workout-sessions"] }`; `queryByLabelText("Mở buổi tập")` là `null`. Sau lần 2: `listSessions` được gọi 2 lần; hiện "Đã thêm Face Pull vào buổi tập". (b) Hiện "Bài tập này không còn trong thư viện". (c) Hiện "Không kết nối được máy chủ"; `invalidateQueries` được gọi với `{ queryKey: ["workout-sessions"] }`. (d) Vẫn hiện "Ép ngực với cáp"; không có button tên khớp `/vào buổi tập$/`; `listSessions`, `startSession`, `addSessionExercise` không được gọi. Các file `__tests__/fe-workout-*.test.ts(x)` vẫn pass |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Thư viện mới: chỉ `expo-image-picker`** (`allow_new_dependencies: yes`).
   - Lý do: bước 1–2 của chức năng 7 bắt buộc chụp ảnh máy tập, mà `package.json` chưa có thư viện nào làm được việc này. Ghi chú `modules.json` cho chọn `expo-image-picker` hoặc `expo-camera`.
   - Chọn `expo-image-picker` vì:
     - một thư viện làm được cả chụp (camera hệ thống tự lấy nét, đủ cho bước 1) lẫn chọn từ thư viện;
     - là module chính thức của Expo, cài bằng `npx expo install` để khớp SDK 58;
     - trùng lựa chọn của spec `fe-progress-gallery` (§6 ý 1), nên cả app chỉ có một thư viện ảnh.
   - Khung quét sống và tự cắt frame (`expo-camera`) để ở Q2.
   - `package.json` đã có `expo-image-picker` (do `fe-progress-gallery` merge trước) thì KHÔNG sửa `package.json`/lockfile. Trong jest, thư viện được mock trong file test.
2. **Endpoint.**
   - Module chỉ gọi trực tiếp `POST /ai/equipment-scans`, tiền tố duy nhất của module trong `modules.json`. Endpoint này có ở `backend/app/api/v1/endpoints/equipment_scans.py`.
   - Dữ liệu của module khác chỉ lấy qua service hoặc hook của module đó (doc 05 §6.3; `frontend-standards.md` §3 "chỉ gọi endpoint có trong Swagger"):
     - `useMe` (`fe-auth`);
     - `listSessions`, `startSession`, `addSessionExercise` (`src/services/workout.ts`, `fe-workout`).
   - Module KHÔNG tự gọi `api` với `/workout-sessions`.
3. **Mở rộng kiểu `AddSessionExerciseRequest.added_via`** trong `src/types/workout.ts` thành `'manual' | 'equipment_scan'`.
   - Căn cứ: backend nhận `equipment_scan` (`schemas/workout.py` dòng 164; `models/enums.py` `AddedVia`). Spec `equipment-recognition` mục 1 bước 5 ghi rõ bước "Thêm vào bài tập hôm nay" dùng `added_via="equipment_scan"`.
   - Đây là thay đổi chỉ mở rộng kiểu, không đổi hành vi của `fe-workout` (Q8).
4. **Gắn ô lối vào** bằng đúng một dòng import và một dòng render trong `ExerciseFilters.tsx`. Căn cứ: §8.3 "Ô 'Quét thiết bị' ở đầu" tab Khám phá. `ScanEntryTile` tự đọc `useMe` (dùng chung cache `['auth','me']`), nên không phải đổi `FilterAccess` hay chữ ký component của `fe-exercise-wiki`.
5. **Mã lỗi** chỉ dùng mã đã đăng ký ở `Claude_api_respone.md` §10:
   - phía quét: `validation_error`, `service_unavailable`, `permission_denied`, `internal_error`;
   - phía buổi tập (§10.3): `session_not_in_progress`, `workout_session_not_found`, `session_already_in_progress`, `exercise_not_found`.
   - `network_error` là hằng nội bộ `NETWORK_ERROR`, không phải mã backend. Token (`token_*`, `account_disabled`) do `client.ts` (core) xử lý.
   - Rẽ nhánh theo `getErrorCode`, KHÔNG so `message`.
6. **Quyền** (`01_rbac.sql`; doc 04 §7 ý 7):
   - quét cần `ai:use` ("Dùng phân tích tư thế, đếm rep, nhận diện thiết bị");
   - thêm vào buổi tập cần `workout:manage_own`;
   - thiếu quyền thì ẩn phần tương ứng và không gọi API, không mở camera.
7. **Kiểm tra ảnh ở client** khớp spec `equipment-recognition` §6 ý 3: chỉ JPEG/PNG, tối đa 10 485 760 byte. Client chặn trước các ca chắc chắn bị 422. Backend vẫn là nơi kiểm cuối (FESCAN-13 ca 1).
8. **Upload.**
   - `multipart/form-data` với đúng một part `image` (tên field của `create_equipment_scan`).
   - Header `Content-Type: multipart/form-data` là header nội dung, không phải header xác thực (`Authorization` do `client.ts` gắn), giống spec `fe-progress-gallery` ý 4.
   - `timeout` 60 giây chỉ cho request này: ảnh có thể tới 10 MB trên mạng di động, cộng thời gian backend gọi AI (timeout 10 giây), nên 20 giây mặc định của `client.ts` có thể không đủ.
9. **Ngưỡng tin cậy do server quyết định.**
   - Client chỉ đọc `is_confident` (≥ 0.60 theo view `ai.v_equipment_scan_results`), không đặt cứng ngưỡng (doc 05 §2.2: số dẫn xuất lấy từ server).
   - Khi chưa đủ tin cậy, backend trả `suggested_exercises = []`. Màn hiện cảnh báo bằng icon kèm chữ (§10.1).
10. **Ảnh bài gợi ý.** `SuggestedExerciseSchema` chỉ có `exercise_id, slug, exercise_name, difficulty_rank` và không có media, nên dòng gợi ý dùng `MediaThumb` dự phòng. Yêu cầu "kèm ảnh GIF" của bước 4 được đáp ứng khi bấm vào bài: màn chi tiết của `fe-exercise-wiki` hiện GIF (Q3).
11. **"Buổi tập hiện tại"** (bước 5) là buổi `in_progress` của user.
    - Backend chỉ cho một buổi `in_progress` (`session_already_in_progress`), nên lấy `limit: 1`.
    - Chưa có buổi nào thì tạo buổi mới tên "Buổi tập hôm nay" (≤ 150 ký tự theo `CreateWorkoutSessionRequest`), rồi thêm bài. Như vậy một lần bấm là đủ, đúng kịch bản "Bấm 'Thêm vào bài tập hôm nay'" (Q6).
    - Mọi kết quả (thành công hay lỗi) đều invalidate `['workout-sessions']`, để thẻ "Buổi tập đang dở" ở trang chủ của `fe-workout` tự cập nhật.
12. **Thứ tự hiển thị** giữ nguyên như server trả: `predictions` sắp `confidence` giảm dần, `suggested_exercises` theo `fn_exercises_for_ai_label`. Client KHÔNG sắp lại.
13. **Không lưu lịch sử ở client.** Kết quả chỉ nằm trong state của mutation; rời màn thì mất. Lịch sử trên server có sẵn qua `GET /ai/equipment-scans`, nhưng màn lịch sử nằm ngoài phạm vi (Q4).
14. **Dùng lại, không viết lại**: `useMe`, `MeStates`, `hasPermission`, `formatNumber`, `getErrorCode`, `getErrorMessage`, `PERMISSION_DENIED_MESSAGE`, các hàm của `src/services/workout.ts` và các component chung ở mục 1.
15. Không sửa file core, không sửa component chung có sẵn, không sửa file của module khác ngoài 2 chỗ ở mục 2.5. Nếu thấy bắt buộc phải sửa thêm (vd plugin quyền camera trong app config) thì dừng lại và báo, không tự sửa.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** `expo-image-picker` cần khai báo plugin trong `app.json`/`app.config.ts` (owner `fe-core`) để có chuỗi xin quyền camera trên iOS (`NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`) và quyền `CAMERA` trên Android, rồi build lại dev build. Đề xuất gộp với Q2 của `fe-progress-gallery`: `["expo-image-picker", { "cameraPermission": "Cho phép ứng dụng dùng camera để chụp ảnh tiến độ và quét thiết bị phòng tập", "photosPermission": "Cho phép ứng dụng chọn ảnh từ thư viện" }]`.
- **Q2.** Kịch bản bước 1–2 có "khung quét tự động bắt nét" và "hệ thống tự động cắt frame". Làm đúng như vậy cần màn camera sống (`expo-camera`, thư viện mới). Nhóm có duyệt thêm `expo-camera` và chạy lại module không, hay camera hệ thống của `expo-image-picker` là đủ?
- **Q3.** Có mở rộng `SuggestedExerciseSchema` của backend (Q6 của `equipment-recognition`) để trả `thumbnail_media_id`, nhờ đó danh sách gợi ý hiện ảnh/GIF ngay (qua `useMediaUrl` của `fe-exercise-wiki`) không?
- **Q4.** Có cần màn "Lịch sử quét" dùng `GET /ai/equipment-scans` (đã có ở backend, phân trang cursor) không? Mỗi phần tử lịch sử không có `suggested_exercises`, nên bấm vào thì chỉ xem lại được tên thiết bị.
- **Q5.** Phản hồi "Kết quả đúng/sai" để fine-tune cần backend làm `POST /ai/equipment-scans/{id}/feedback` và đăng ký mã `equipment_scan_not_found` ở `Claude_api_respone.md` §10 (đề xuất status 404), như Q1 của `equipment-recognition`. Khi có thì chạy thêm một vòng FE.
- **Q6.** Khi chưa có buổi đang dở, module tự tạo buổi "Buổi tập hôm nay". Nhóm muốn giữ cách này, hay hỏi xác nhận trước, hay gắn với lịch tập hôm nay (`/scheduled-workouts`, nhưng `POST /workout-sessions` chưa nhận `scheduled_workout_id`, Q3 của `fe-workout`)?
- **Q7.** Khi kết quả chưa đủ tin cậy, có thêm nút "Xem bài tập dùng {thiết bị}" để mở tab Khám phá đã lọc sẵn theo thiết bị không? Việc này cần `fe-exercise-wiki` nhận tham số route cho bộ lọc thiết bị.
- **Q8.** Owner `fe-workout` (member3) xác nhận việc mở rộng kiểu `AddSessionExerciseRequest.added_via` thành `'manual' | 'equipment_scan'` trong `src/types/workout.ts`. Cũng nên thêm `'wiki'` cho `fe-exercise-wiki` (Q3 của spec đó) ở vòng sau.
