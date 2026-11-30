---
module: fe-progress-gallery
branch: feat/add-progress-gallery-screens
commit_scope: fe-gallery
owner: phuc
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: yes
---

# Module: FE Nhật ký ảnh tiến độ: lưới ảnh theo thời gian, thêm ảnh (chụp/chọn, góc chụp), so sánh Before/After bằng thanh trượt

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module dựng phần giao diện React Native (Expo) cho **chức năng số 4, Progress Gallery – Nhật ký ảnh** trong "Mô tả dự án". Người dùng mở màn này từ tab **Báo cáo** (`frontend-standards.md` §8.3, dòng "Nhật ký ảnh"). Bảng dưới cho biết bước nào của kịch bản do màn nào phục vụ:

| Bước (Mô tả dự án, mục 4) | Màn / thành phần trong module | API |
|---|---|---|
| 1. Khởi tạo: bấm "Thêm ảnh mới", chọn "Chụp ảnh trực tiếp" hoặc "Tải ảnh từ thư viện" | Lưới ảnh → màn Thêm ảnh (2 nút chọn nguồn) | — |
| 2. Chụp hoặc chọn ảnh, xem trước, gán nhãn góc chụp (Mặt trước / Mặt bên / Mặt sau) | Màn Thêm ảnh: ảnh xem trước, `Chip` góc chụp, ô ghi chú | `expo-image-picker` (thư viện mới, mục 6 ý 1) |
| 3. Bấm "Lưu vào nhật ký"; backend đóng watermark (Ngày – Cân nặng – % Mỡ) | Nút "Lưu vào nhật ký" | `POST /progress-photos` (multipart) |
| 4. Xem bộ sưu tập: lưới ảnh theo mốc thời gian, mỗi ảnh có (Ngày chụp – Cân nặng – % Mỡ) | Lưới ảnh, nhóm theo tháng, lọc theo góc | `GET /progress-photos`, `GET /media/{media_id}` (thumbnail) |
| 5. Tích chọn 2 ảnh ở 2 thời điểm, bấm "So sánh"; giao diện so sánh có thanh trượt kéo được | Chọn 2 ảnh trên lưới → màn So sánh với `ComparisonSlider`; lưu cặp; xem lại các cặp đã lưu | `POST /photo-comparisons`, `GET /photo-comparisons`, `GET /media/{media_id}` (ảnh watermark) |

Hiện trạng code (đã kiểm tra):
- Backend đã có và đã merge:
  - `backend/app/api/v1/endpoints/gallery.py` và `schemas/gallery.py` (module `progress-gallery`): `POST/GET /progress-photos`, `POST/GET /photo-comparisons`, quyền `progress_photo:manage_own`.
  - `backend/app/api/v1/endpoints/media.py` và `schemas/media.py` (module `be-media-delivery`): `GET /media/{media_id}` trả `MediaResponse` có `url` (presigned S3, hoặc đường dẫn tương đối `/api/v1/media/{id}/content` khi lưu local); `GET /media/{media_id}/content`.
- Frontend đã merge `fe-core` và `fe-auth`. Dùng lại, KHÔNG viết lại:
  - core, chỉ dùng, KHÔNG sửa: `src/services/api/client.ts` (`api`, `API_BASE_URL`), `src/services/api/errors.ts` (`getErrorCode`, `getFieldErrors`, `getErrorMessage`, `NETWORK_ERROR`), `src/styles/theme.ts`;
  - hook và kiểu: `src/hooks/auth/useMe.ts` (`useMe`), `src/types/page.ts` (`Page<T>`), `src/types/auth.ts` (`Me`, `UnitSystem`);
  - tiện ích: `src/utils/format.ts` (`formatNumber`, `formatDate`), `src/utils/units.ts` (`formatWeight`, `kgToLb`);
  - xử lý lỗi: `src/screens/auth/form-errors.ts` (`toFormErrors`, `PERMISSION_DENIED_MESSAGE`), `src/screens/profile/screen-error.ts` (`screenErrorMessage`);
  - component chung `src/components/common/`: `Screen`, `SectionHeader`, `Chip`, `GradientButton`, `TextField`, `AppText`, `MediaThumb`, `LoadingState`, `ErrorState`, `EmptyState`;
  - mẫu layout `src/app/account/_layout.tsx`.
- **Chưa có:**
  - `src/screens/progress-gallery/` (chỉ có `.gitkeep`);
  - service, kiểu, hook của feature;
  - thư viện chụp/chọn ảnh (`package.json` không có `expo-image-picker`).
- `fe-dashboard` và `fe-exercise-wiki` **chưa merge**: `src/screens/dashboard/ReportScreen.tsx` vẫn là màn giữ chỗ, và `useMediaUrl`/`resolveMediaUrl` của `fe-exercise-wiki` chưa có. Module này tự làm phần lấy URL media trong thư mục feature của mình (mục 6 ý 6).

## 2. Phạm vi

### 2.1. Màn hình (theo `frontend-standards.md` §8.3, dòng "Nhật ký ảnh")

| Màn hình (file trong `src/screens/`) | Route (`src/app/`) | Ảnh mẫu (`docs/ui-refs/home-workout/`) | Endpoint backend (qua `api`, base `/api/v1`) và quyền |
|---|---|---|---|
| Lưới ảnh `progress-gallery/GalleryScreen.tsx` | `progress/index.tsx` → `/progress` | Không có ảnh mẫu riêng (§8.3 ghi "—"). Học phong cách: `11-report-history-weight.jpg` (thẻ trắng của tab Báo cáo), `07-challenges.jpg` (Chip lọc), `08-plan-detail.jpg` (`GradientButton`) | `GET /auth/me` (đăng nhập, qua `useMe`); `GET /progress-photos` (`progress_photo:manage_own`); `GET /media/{media_id}` (đăng nhập, chủ sở hữu) |
| Thêm ảnh `progress-gallery/AddPhotoScreen.tsx` | `progress/new.tsx` → `/progress/new` | `08-plan-detail.jpg` (ảnh lớn phía trên, nút gradient), `07-challenges.jpg` (Chip) | `GET /auth/me`; `POST /progress-photos` (`progress_photo:manage_own`) |
| So sánh `progress-gallery/CompareScreen.tsx` | `progress/compare.tsx` → `/progress/compare` | `08-plan-detail.jpg` (bố cục ảnh lớn + tấm thông tin) | `GET /media/{media_id}`; `POST /photo-comparisons` (`progress_photo:manage_own`) |
| Cặp so sánh đã lưu `progress-gallery/ComparisonsScreen.tsx` | `progress/comparisons.tsx` → `/progress/comparisons` | `04-home-stretch-goals.jpg` (danh sách trong thẻ trắng) | `GET /auth/me`; `GET /photo-comparisons` (`progress_photo:manage_own`) |
| Lối vào `progress-gallery/ProgressGalleryEntry.tsx` (component, không phải route) | — | `11-report-history-weight.jpg` (thẻ trên tab Báo cáo) | `GET /auth/me` |

Route trong `src/app/` chỉ là file mỏng `export { default } from '@/screens/progress-gallery/...'` (`frontend-standards.md` §2). Thêm `src/app/progress/_layout.tsx` giống hệt `src/app/account/_layout.tsx`: Stack `headerShown: false`, chuyển về `/login` khi `AUTH_REQUIRED && status === 'signedOut'`. Mỗi màn trong `progress/` có nút quay lại (`accessibilityLabel="Quay lại"`, gọi `router.back()`).

### 2.2. Luồng bắt buộc

- **Quyền** (doc 04 §7 ý 7): chỉ dựa vào `me.permissions` của `useMe()`, không suy luận từ tên role. Quyền cần là `progress_photo:manage_own`, gọi tắt là **PERM**.
  - `useMe` đang tải thì hiện `LoadingState`. `useMe` lỗi thì hiện `ErrorState` với `getErrorMessage(err)` và nút "Thử lại" (refetch `me`).
  - Thiếu PERM, ở Lưới ảnh, Thêm ảnh và Cặp so sánh đã lưu: hiện `EmptyState` "Bạn không có quyền xem nhật ký ảnh". KHÔNG gọi `listProgressPhotos`, `listPhotoComparisons`, `getMedia`, và không hiện nút "Thêm ảnh mới".
  - `ProgressGalleryEntry` trả `null` khi thiếu PERM, hoặc khi `me` đang tải hay lỗi.
  - Server trả 403 `permission_denied` (vd quyền bị thu hồi khi cache `me` còn cũ): hiện "Bạn không có quyền thực hiện thao tác này" (`PERMISSION_DENIED_MESSAGE`).
- **Lưới ảnh** (`GalleryScreen`), theo thứ tự:
  1. Nút "Quay lại" và tiêu đề "Nhật ký ảnh" (`display`). Bên phải có link "Cặp so sánh đã lưu" → `router.push('/progress/comparisons')`.
  2. `GradientButton` "Thêm ảnh mới" → `router.push('/progress/new')`. Nút này hiện ở cả trạng thái rỗng.
  3. Hàng `Chip` lọc góc: "Tất cả" (mặc định), "Mặt trước" (`front`), "Mặt bên" (`side`), "Mặt sau" (`back`). Đổi chip thì tải lại danh sách theo `angle` và xoá lựa chọn so sánh.
  4. Danh sách dùng `useProgressPhotos(angle)`. Ảnh được nhóm theo tháng bằng `groupPhotosByMonth`, giữ nguyên thứ tự server trả (`taken_at` giảm dần) và KHÔNG sắp lại. Mỗi nhóm có tiêu đề "Tháng {m}/{yyyy}". Ảnh xếp lưới 2 hoặc 3 cột.
     - Danh sách (FlatList hoặc SectionList) có `testID="progress-photo-list"`. `onEndReached` gọi `fetchNextPage` khi `hasNextPage`.
  5. **Ô ảnh** (`PhotoTile`) là `Pressable`, `accessibilityRole="button"`, `accessibilityLabel` = `"Ảnh {formatDate(taken_date)}, {angleLabel(angle)}"`, `accessibilityState={{ selected }}`.
     - Ảnh: `MediaThumb` với `uri = usePhotoMediaUrl(thumbnail_media_id)`. `thumbnail_media_id = null` thì không gọi `getMedia` và `MediaThumb` hiện khối dự phòng "Chưa có ảnh".
     - Dòng chú thích `photoCaption(photo, me.unit_system)`.
     - Nhãn trạng thái `statusLabel(processing_status)` chỉ hiện khi chuỗi khác rỗng.
     - Bấm ô thì chọn hoặc bỏ chọn ảnh theo `toggleSelection`, tối đa 2 ảnh.
  6. Thanh so sánh (chỉ hiện khi danh sách có dữ liệu):
     - dòng gợi ý: chưa chọn ảnh nào thì "Chọn 2 ảnh để so sánh", đã chọn `n` ảnh thì "Đã chọn {n}/2";
     - `GradientButton` "So sánh", `disabled` khi số ảnh đã chọn khác 2.
     - Bấm "So sánh" thì gọi `orderPair(a, b)`. Kết quả `null` (cùng `taken_at`) thì hiện "Hai ảnh phải chụp ở hai thời điểm khác nhau" và không điều hướng. Ngược lại gọi `useComparePair.getState().setPair({ before, after, comparisonId: null, title: null })` rồi `router.push('/progress/compare')`.
  - **4 trạng thái** (dữ liệu chính là `GET /progress-photos`):
    - đang tải: `LoadingState`;
    - lỗi: `ErrorState` với `screenErrorMessage(err)` và nút "Thử lại" (refetch);
    - rỗng: chip "Tất cả" thì `EmptyState` "Chưa có ảnh tiến độ" (message "Bấm \"Thêm ảnh mới\" để bắt đầu nhật ký"), chip góc khác thì "Chưa có ảnh ở góc chụp này";
    - có dữ liệu.
- **Thêm ảnh** (`AddPhotoScreen`), tiêu đề "Thêm ảnh mới":
  - **Chưa có ảnh**: hai nút "Chụp ảnh trực tiếp" và "Tải ảnh từ thư viện" (bước 1).
    - "Chụp ảnh trực tiếp": gọi `ImagePicker.requestCameraPermissionsAsync()`. `granted = false` thì hiện "Cần quyền truy cập camera để chụp ảnh" và KHÔNG gọi `launchCameraAsync`. Được cấp quyền thì gọi `ImagePicker.launchCameraAsync(PICKER_OPTIONS)`.
    - "Tải ảnh từ thư viện": gọi `ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS)`. Không xin quyền thư viện, vì picker hệ thống không cần.
    - `PICKER_OPTIONS = { mediaTypes: ['images'], quality: 0.8, exif: false }`.
    - Kết quả `canceled = true` thì giữ nguyên màn.
    - Có ảnh thì chạy `validateAsset(assets[0])`. Có lỗi thì hiện thông điệp lỗi và vẫn ở bước chọn ảnh. Hợp lệ thì lưu ảnh cùng `capture_source` (`camera` hoặc `library`).
  - **Đã có ảnh** (bước 2):
    - ảnh xem trước (`expo-image`, `accessibilityLabel="Ảnh xem trước"`, `uri` là `asset.uri` cục bộ);
    - 3 `Chip` góc chụp "Mặt trước" (mặc định chọn), "Mặt bên", "Mặt sau";
    - `TextField` "Ghi chú" (không bắt buộc);
    - nút "Chọn ảnh khác" (quay về bước chọn nguồn, xoá ảnh và lỗi);
    - `GradientButton` "Lưu vào nhật ký".
  - **Lưu** (bước 3):
    - Ghi chú sau `trim()` dài hơn 500 ký tự thì hiện "Ghi chú tối đa 500 ký tự" dưới ô và không gọi API.
    - Gọi `uploadProgressPhoto({ file: buildUploadFile(asset), angle, capture_source, note? })`. Key `note` chỉ có khi ghi chú sau `trim()` khác rỗng (giá trị là chuỗi đã trim). KHÔNG gửi `taken_at`: server mặc định là giờ hiện tại (mục 6 ý 4).
    - Trong lúc chờ API, nút ở trạng thái `loading` để không gửi hai lần.
    - Thành công (201, kể cả khi `processing_status = 'failed'`): `invalidateQueries({ queryKey: ['progress-photos'] })` rồi `router.back()`.
    - Lỗi: hiện theo bảng 2.4, không điều hướng, bấm lưu lại được.
- **So sánh** (`CompareScreen`), tiêu đề "So sánh Before/After":
  - Đọc cặp ảnh từ `useComparePair`. `before` hoặc `after` là `null` thì hiện `EmptyState` "Chưa chọn ảnh để so sánh", kèm nút "Quay lại".
  - Có cặp ảnh:
    - `ComparisonSlider` với `beforeUri = usePhotoMediaUrl(pickFullMediaId(before))` và `afterUri = usePhotoMediaUrl(pickFullMediaId(after))`;
    - hai dòng chú thích: nhãn "Trước" kèm `photoCaption(before, unit)`, nhãn "Sau" kèm `photoCaption(after, unit)`. Mỗi chú thích là một phần tử `Text` riêng, chứa đúng chuỗi của `photoCaption`.
  - `comparisonId = null` (cặp chưa lưu):
    - có `TextField` "Tiêu đề" (không bắt buộc) và `GradientButton` "Lưu cặp so sánh";
    - tiêu đề sau `trim()` dài hơn 100 ký tự thì hiện "Tiêu đề tối đa 100 ký tự" và không gọi API;
    - gọi `createPhotoComparison({ before_photo_id: before.id, after_photo_id: after.id, title? })`. Key `title` chỉ có khi tiêu đề sau trim khác rỗng. Nút ở trạng thái `loading` khi đang chờ;
    - thành công: `setPair` cập nhật `comparisonId = res.id` và `title = res.title`, `invalidateQueries({ queryKey: ['photo-comparisons'] })`, ẩn ô tiêu đề và nút lưu, hiện "Đã lưu cặp so sánh".
  - `comparisonId` khác `null` (mở từ danh sách đã lưu): không có ô "Tiêu đề", không có nút "Lưu cặp so sánh". Hiện `title` khi khác null.
- **`ComparisonSlider`** (`src/screens/progress-gallery/ComparisonSlider.tsx`), props `{ beforeUri: string | null; afterUri: string | null; initialPosition?: number }`, mặc định 0,5:
  - Hai ảnh chồng nhau cùng khung. Ảnh "Sau" nằm dưới, phủ cả khung. Ảnh "Trước" nằm trên, bị cắt theo chiều ngang còn `position × width` tính từ mép trái. Một tay kéo dọc nằm ở vị trí cắt. Nhãn "Trước" ở góc trên trái, "Sau" ở góc trên phải. `uri = null` thì hiện `MediaThumb` dự phòng.
  - Khung là `View` có:
    - `accessibilityRole="adjustable"`, `accessibilityLabel="Thanh trượt so sánh"`;
    - `accessibilityValue={{ min: 0, max: 100, now: Math.round(position * 100) }}`;
    - `accessibilityActions` `increment`/`decrement`: mỗi lần ±10, kẹp trong 0–100.
  - Kéo: `onLayout` lưu `width`. `onStartShouldSetResponder`/`onMoveShouldSetResponder` trả `true`. `onResponderGrant` và `onResponderMove` đặt `position = positionFromTouch(nativeEvent.locationX, width)`. Các ảnh con có `pointerEvents="none"`, để `locationX` tính theo khung.
  - KHÔNG dùng `react-native-image-slider-v2` (mục 6 ý 1).
- **Cặp so sánh đã lưu** (`ComparisonsScreen`), tiêu đề "Cặp so sánh đã lưu":
  - Dùng `usePhotoComparisons()`. Danh sách có `testID="photo-comparison-list"`; `onEndReached` gọi `fetchNextPage` khi `hasNextPage`.
  - Mỗi thẻ là `Pressable` có `accessibilityLabel` = `"Xem so sánh {title ?? 'Không có tiêu đề'}"`. Thẻ hiện:
    - `title`, hoặc "Không có tiêu đề" khi `title` là null;
    - `"{formatDate(before.taken_date)} → {formatDate(after.taken_date)}"`;
    - `"{formatWeight(before.weight_kg, unit)} → {formatWeight(after.weight_kg, unit)}"`, chỉ khi cả hai `weight_kg` khác null.
  - Bấm thẻ: `setPair({ before, after, comparisonId: c.id, title: c.title })` rồi `router.push('/progress/compare')`.
  - 4 trạng thái: tải (`LoadingState`); lỗi (`ErrorState` + "Thử lại"); rỗng ("Chưa có cặp so sánh nào"); có dữ liệu.
- **`ProgressGalleryEntry`**: thẻ có icon `images-outline`, chữ "Nhật ký ảnh" và dòng phụ "Ảnh vóc dáng và so sánh Before/After". Toàn thẻ là `Pressable`, `accessibilityRole="button"`, `accessibilityLabel="Nhật ký ảnh"` → `router.push('/progress')`. Module KHÔNG gắn thẻ này vào `ReportScreen` (mục 6 ý 9, Q1).

### 2.3. Service, kiểu, hook, hàm thuần (tên cố định để test mock thống nhất)

| Hàm | File | Gọi | Trả về |
|---|---|---|---|
| `listProgressPhotos(params)` | `src/services/progress-gallery.ts` | `api.get('/progress-photos', { params })`; `params` gồm `limit`, `angle?`, `cursor?` | `Page<ProgressPhoto>` |
| `uploadProgressPhoto(input)` | `src/services/progress-gallery.ts` | Tạo `FormData`, gọi `append` theo đúng thứ tự: `('file', input.file)`, `('angle', input.angle)`, `('capture_source', input.capture_source)`, rồi `('note', input.note.trim())` chỉ khi `note` sau trim khác rỗng. Sau đó `api.post('/progress-photos', form, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: UPLOAD_TIMEOUT_MS })` với `UPLOAD_TIMEOUT_MS = 60_000` | `ProgressPhoto` |
| `listPhotoComparisons(params)` | `src/services/progress-gallery.ts` | `api.get('/photo-comparisons', { params })`; `params` gồm `limit`, `cursor?` | `Page<PhotoComparison>` |
| `createPhotoComparison(body)` | `src/services/progress-gallery.ts` | `api.post('/photo-comparisons', body)` | `PhotoComparison` |
| `getMedia(mediaId)` | `src/services/progress-gallery.ts` | `api.get('/media/' + mediaId)` | `MediaFile` |

Mọi hàm trả `res.data`, không đọc `.data.data` (`Claude_api_respone.md` §1, §5).

Kiểu (`src/types/progress-gallery.ts`, snake_case, khớp `backend/app/schemas/gallery.py` và `media.py`). UUID là `string`; ngày là chuỗi `yyyy-mm-dd`; thời điểm là chuỗi ISO UTC:
- `PhotoAngle` = `'front' | 'side' | 'back'`. `CaptureSource` = `'camera' | 'library'`. `ProcessingStatus` = `'queued' | 'processing' | 'completed' | 'failed' | 'cancelled'` (`JobStatus` trong `app/models/enums.py`).
- `ProgressPhoto`: `id`, `angle`, `capture_source`, `taken_at`, `taken_date`, `note` (string hoặc null), `processing_status`, `original_media_id`, `watermarked_media_id` (string hoặc null), `thumbnail_media_id` (string hoặc null), `measurement_id` (string hoặc null), `measured_at` (string hoặc null), `weight_kg` (number hoặc null), `body_fat_pct` (number hoặc null), `created_at`.
- `PhotoComparison`: `id`, `title` (string hoặc null), `before` (`ProgressPhoto`), `after` (`ProgressPhoto`), `created_at`.
- `CreatePhotoComparisonRequest`: `before_photo_id`, `after_photo_id`, `title?`.
- `UploadFile` = `{ uri: string; name: string; type: 'image/jpeg' | 'image/png' }`. `UploadPhotoInput` = `{ file: UploadFile; angle: PhotoAngle; capture_source: CaptureSource; note?: string }`.
- `PhotoListParams` = `{ limit: number; angle?: PhotoAngle; cursor?: string }`. `ComparisonListParams` = `{ limit: number; cursor?: string }`.
- `MediaFile`: `id`, `mime_type`, `size_bytes`, `width_px`, `height_px`, `duration_ms`, `url`, `url_expires_at`, `created_at`.
- `PickedAsset` = `{ uri: string; mimeType?: string | null; fileName?: string | null; fileSize?: number | null; width?: number; height?: number }`. Đây là tập con của `ImagePickerAsset`.

Hook (`src/hooks/progress-gallery/`), query key cố định:
- `useProgressPhotos(angle: PhotoAngle | null)`: `useInfiniteQuery`, key `['progress-photos', angle ?? 'all']`, `queryFn` gọi `listProgressPhotos(buildPhotoListParams(angle, pageParam))`, `getNextPageParam = p => p.pagination.has_more ? p.pagination.next_cursor : undefined`, `enabled` khi có PERM.
- `usePhotoComparisons()`: `useInfiniteQuery`, key `['photo-comparisons']`, params `{ limit: 20 }` và `cursor` (chỉ khi khác `undefined`), `enabled` khi có PERM.
- `usePhotoMediaUrl(mediaId: string | null)`:
  - `queryKey ['media', mediaId]` (trùng key với `useMediaUrl` của `fe-exercise-wiki`, cache chung một dạng `MediaFile`), `queryFn` là `getMedia`;
  - `enabled: mediaId !== null`, `retry: false`, `staleTime: MEDIA_STALE_MS = 600_000`;
  - trả `string | null` = `resolveMediaUrl(data.url)`. Đang tải, lỗi hoặc `mediaId = null` thì trả `null`, và KHÔNG hiện thông điệp lỗi.
- `useComparePair`: store `zustand` (`src/hooks/progress-gallery/useComparePair.ts`). State `{ before: ProgressPhoto | null; after: ProgressPhoto | null; comparisonId: string | null; title: string | null }`, hàm `setPair(state)` và `clear()`. Giá trị đầu đều `null`.

Hàm thuần (`src/screens/progress-gallery/gallery-utils.ts`, export `PHOTO_PAGE_LIMIT = 30`, `COMPARISON_PAGE_LIMIT = 20`, `MAX_UPLOAD_BYTES = 10_485_760`, `NOTE_MAX_LENGTH = 500`, `TITLE_MAX_LENGTH = 100`):
- `angleLabel(a)`: `front` → "Mặt trước", `side` → "Mặt bên", `back` → "Mặt sau".
- `statusLabel(s)`: `queued`, `processing` → "Đang xử lý"; `failed` → "Xử lý lỗi"; `cancelled` → "Đã huỷ"; `completed` → "".
- `photoCaption(photo, unit: UnitSystem | null)`: nối bằng `" · "` các phần:
  - `formatDate(taken_date)`;
  - `formatWeight(weight_kg, unit)` khi khác null;
  - `"{formatNumber(body_fat_pct, 1)}% mỡ"` khi khác null.
- `groupPhotosByMonth(photos)`: trả `{ key: 'yyyy-mm'; title: string; data: ProgressPhoto[] }[]`.
  - Khoá lấy theo 7 ký tự đầu của `taken_date` (xử lý bằng chuỗi, không qua `Date`).
  - `title` = `"Tháng {m}/{yyyy}"`, tháng không có số 0 đứng đầu.
  - Giữ nguyên thứ tự xuất hiện của nhóm và của ảnh trong nhóm.
- `orderPair(a, b)`: so `Date.parse(taken_at)`. Trả `{ before, after }`, ảnh sớm hơn là `before`. Bằng nhau thì trả `null`.
- `toggleSelection(ids: string[], id: string): string[]`: đã có `id` thì bỏ ra; chưa có và `ids.length < 2` thì thêm vào cuối; đã đủ 2 thì trả mảng giữ nguyên nội dung.
- `buildPhotoListParams(angle, cursor?)`: luôn có `limit: 30`. Có `angle` khi khác null, có `cursor` khi khác `undefined`.
- `resolveMediaUrl(url: string, apiBaseUrl: string = API_BASE_URL): string | null`:
  - bắt đầu bằng `http://` hoặc `https://` thì trả nguyên;
  - bắt đầu bằng `/` thì trả `apiBaseUrl` bỏ đuôi `/api/v1` (có hoặc không có `/` cuối), nối với `url`;
  - còn lại (kể cả rỗng) trả `null`.
- `pickFullMediaId(photo)`: `watermarked_media_id ?? original_media_id`.
- `positionFromTouch(x: number, width: number): number`: `width ≤ 0` thì trả `0.5`; ngược lại trả `x / width` kẹp trong `[0, 1]`.
- `validateAsset(asset: PickedAsset): string | null`:
  - Định dạng: lấy `asset.mimeType`; không có thì suy từ đuôi của `fileName`, rồi của `uri`, không phân biệt hoa thường (`.jpg`/`.jpeg` → `image/jpeg`, `.png` → `image/png`). Không phải `image/jpeg` hay `image/png` thì trả "Chỉ hỗ trợ ảnh JPEG hoặc PNG".
  - Dung lượng: `fileSize` khác null và lớn hơn `MAX_UPLOAD_BYTES` thì trả "Ảnh vượt quá 10 MB".
  - Hợp lệ thì trả `null`.
- `buildUploadFile(asset)`: trả `{ uri, name, type }`, với `type` là định dạng xác định như trên và `name = fileName ?? ('progress.jpg' | 'progress.png' theo type)`.

### 2.4. Nhãn và thông điệp (test khẳng định đúng các chuỗi này)

Nút và phần tử bấm được (`accessibilityLabel` = chữ trên nút): "Quay lại", "Thêm ảnh mới", "Cặp so sánh đã lưu", "So sánh", "Chụp ảnh trực tiếp", "Tải ảnh từ thư viện", "Chọn ảnh khác", "Lưu vào nhật ký", "Lưu cặp so sánh", "Thử lại", "Nhật ký ảnh". Chip: "Tất cả", "Mặt trước", "Mặt bên", "Mặt sau". Nhãn ô nhập: "Ghi chú", "Tiêu đề". Tiêu đề màn: "Nhật ký ảnh", "Thêm ảnh mới", "So sánh Before/After", "Cặp so sánh đã lưu".

| Ngữ cảnh | Điều kiện (rẽ nhánh theo `getErrorCode`, không so `message`) | Thông điệp |
|---|---|---|
| Lưới, Thêm ảnh, Đã lưu | `me.permissions` thiếu PERM | Bạn không có quyền xem nhật ký ảnh |
| Mọi màn | `permission_denied` (403) | Bạn không có quyền thực hiện thao tác này |
| Thêm ảnh | `service_unavailable` (503) | Kho lưu trữ ảnh đang gián đoạn, vui lòng thử lại sau |
| Thêm ảnh | `validation_error` (422) | `details[].message` của field `file` hiện ngay dưới ảnh xem trước; field `note` hiện dưới ô "Ghi chú" (`toFormErrors` với `fields: ['file','note']`). Field khác (`angle`, `capture_source`, `taken_at`) thì hiện `getErrorMessage(err)` |
| So sánh | `conflict` (409) | Cặp ảnh này đã được lưu trước đó |
| So sánh | `validation_error` (422) | Field `title` hiện dưới ô "Tiêu đề"; field khác (`before_photo_id`, `after_photo_id`) thì hiện `getErrorMessage(err)` |
| Mọi màn | `network_error` và mã khác | `getErrorMessage(err)` (lỗi mạng: "Không kết nối được máy chủ") |
| Client | camera bị từ chối quyền | Cần quyền truy cập camera để chụp ảnh |
| Client | `validateAsset` | Chỉ hỗ trợ ảnh JPEG hoặc PNG · Ảnh vượt quá 10 MB |
| Client | ghi chú > 500 / tiêu đề > 100 ký tự (sau trim) | Ghi chú tối đa 500 ký tự · Tiêu đề tối đa 100 ký tự |
| Client | 2 ảnh cùng `taken_at` | Hai ảnh phải chụp ở hai thời điểm khác nhau |
| Lưới | chưa chọn / đã chọn n ảnh | Chọn 2 ảnh để so sánh · Đã chọn {n}/2 |
| Lưới rỗng | chip "Tất cả" / chip góc | Chưa có ảnh tiến độ · Chưa có ảnh ở góc chụp này |
| Ô ảnh | `statusLabel` | Đang xử lý · Xử lý lỗi · Đã huỷ |
| So sánh | không có cặp / lưu xong | Chưa chọn ảnh để so sánh · Đã lưu cặp so sánh |
| Đã lưu | `data = []` / `title = null` | Chưa có cặp so sánh nào · Không có tiêu đề |

### 2.5. File được thêm/sửa

- Thêm:
  - `src/screens/progress-gallery/*`: 4 màn, `ProgressGalleryEntry.tsx`, `ComparisonSlider.tsx`, `PhotoTile.tsx`, `gallery-utils.ts` và component con;
  - `src/services/progress-gallery.ts`, `src/types/progress-gallery.ts`, `src/hooks/progress-gallery/*`;
  - route `src/app/progress/_layout.tsx`, `index.tsx`, `new.tsx`, `compare.tsx`, `comparisons.tsx`;
  - test `__tests__/fe-gallery-*.test.ts(x)`.
- Sửa: `package.json` và lockfile, **chỉ** để thêm `expo-image-picker` bằng `npx expo install expo-image-picker` (bản khớp Expo SDK 58). Không thêm hay nâng thư viện nào khác.

## 3. Ngoài phạm vi

- Gắn `ProgressGalleryEntry` vào tab Báo cáo (`ReportScreen.tsx` thuộc `fe-dashboard`) (Q1).
- Xem ảnh đơn toàn màn, sửa góc chụp hay ghi chú, xoá ảnh, xoá cặp so sánh: backend chưa có route `/{id}` (Q1, Q2 của spec `progress-gallery`).
- Chọn `taken_at` (lấy theo EXIF hoặc người dùng chọn ngày) (Q4).
- Hỗ trợ HEIC/WebP: backend trả 422 (Q6 của `progress-gallery`), client chặn bằng `validateAsset` (Q5).
- Tự gắn header Bearer cho ảnh ở chế độ `STORAGE_BACKEND=local` (Q3).
- Chia sẻ ảnh hay cặp so sánh lên mạng xã hội; tải ảnh về máy.
- Cấu hình plugin quyền camera trong `app.json`/`app.config.ts` (file core) (Q2).
- Sửa file core: `src/services/api/`, `theme.ts`, `_layout.tsx`, `jest.config.js`, `jest.setup.ts`, `tsconfig.json`, app config. Sửa component chung có sẵn trong `src/components/common/`.
- Kiểm tra giao diện bằng ảnh: agent không nhìn thấy giao diện. Owner mở app trên điện thoại sau khi merge (`frontend-standards.md` §7).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- "Mô tả dự án", mục 4 Progress Gallery (bản text: `_shared/mo-ta-du-an.txt`).
- `docs/guides/frontend-standards.md`: toàn bộ; đặc biệt §1 (thư viện), §2 (layout, file core), §3, §4, §5, §6, §8.1–§8.3, §9.
- `docs/ui-refs/home-workout/README.md`. Mở ảnh `11-report-history-weight.jpg`, `07-challenges.jpg`, `08-plan-detail.jpg`, `04-home-stretch-goals.jpg`.
- `AGENT_RESOURCES.md` §0 (không bịa số liệu), §3. Module không hiển thị dữ liệu bài tập.
- `docs/architecture/Claude_api_respone.md` §1, §2, §3, §4, §5, §10. `docs/architecture/04-auth-strategy.md` §7 (ý 7: ẩn/hiện theo `permissions`).
- Spec `docs/features/progress-gallery.md` (§2, §6: quy cách field, giới hạn 10 MiB, `note` ≤ 500, `title` ≤ 100, Before chụp trước After, 409 `conflict`, 503 `service_unavailable`) và `docs/features/be-media-delivery.md` (§6 ý 3, 5: quy tắc sở hữu, `url` local và presigned, TTL 900 giây).
- Spec `docs/features/fe-exercise-wiki.md` §2.3 (`useMediaUrl`, `resolveMediaUrl`), để hàm của module này cùng hành vi; `docs/features/fe-dashboard.md` §5 (mẫu test, dữ liệu giả).
- Schema và endpoint backend thật: `backend/app/schemas/gallery.py`, `backend/app/schemas/media.py`, `backend/app/api/v1/endpoints/gallery.py`, `backend/app/api/v1/endpoints/media.py`, `backend/app/models/enums.py` (`PhotoAngle`, `CaptureSource`, `JobStatus`).
- Code: `src/components/common/*` (đặc biệt `Chip`, `GradientButton`, `TextField`, `MediaThumb`, `StateViews`), `src/hooks/auth/useMe.ts`, `src/utils/format.ts`, `src/utils/units.ts`, `src/screens/auth/form-errors.ts`, `src/screens/profile/screen-error.ts`, `src/app/account/_layout.tsx`, `jest.setup.ts`, `__tests__/fe-auth-goals.test.tsx` (mẫu mock service, `expo-router`, `QueryClient`).
- Dữ liệu seed tham chiếu: `docs/database/test-dataset.md` §2, `database/postgresql/seeds/95_test_media_reports.sql` (ảnh demo w00/w06/side, cặp "6 tuần giảm mỡ"), `01_rbac.sql` (role `user` có `progress_photo:manage_own`; `content_editor` không có).

**Giao diện** (agent mở ảnh để đối chiếu; không viết TC kiểu "giống ảnh"):
- Nền `background`. Tiêu đề màn `display` (VIẾT HOA tự động). Lề màn 16, giữa các mục 32. Nhóm tháng dùng `SectionHeader`.
- Ô ảnh: bo `thumb` 20, tỉ lệ 3:4, chú thích `meta` bên dưới. Nhãn trạng thái là viên `pill`: "Đang xử lý" nền `tagPeach`, "Xử lý lỗi" chữ `flame`. Ô đang chọn có viền 2 px `primary` và dấu tick tròn `primary` ở góc.
- Chip lọc và chip góc chụp dùng `Chip` (biến thể `solid` khi đang chọn, như ảnh 07). Nút chính dùng `GradientButton` (ảnh 08).
- Màn Thêm ảnh: ảnh xem trước lớn phía trên, bo `hero` 24. Hai nút chọn nguồn là thẻ `surface` có icon Ionicons `camera-outline` / `images-outline`.
- Thanh trượt: tay kéo là vạch `onPrimary` có nút tròn ở giữa (icon `swap-horizontal`). Nhãn "Trước"/"Sau" là viên nền `glass`. Khung bo `hero`.
- Thẻ trong "Cặp so sánh đã lưu" và `ProgressGalleryEntry`: thẻ `surface` bo `card`, mũi tên tròn bên phải như ảnh 04.
- Có chế độ tối qua `useTheme()`. Phần tử bấm được cao ≥ 44 pt. Không viết mã màu hay pixel rời rạc. Không dùng logo, ảnh người mẫu hay quảng cáo của app mẫu.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test jest có ID ở đầu tên (`it('FEGAL-01 …')`) và mọi test đó pass.

Quy ước chung:
- **Không gọi backend thật.**
  - Test màn hình dùng `jest.mock('@/services/progress-gallery')` và `jest.mock('@/services/auth')` (`getMe`).
  - Riêng FEGAL-03 kiểm tầng service bằng `jest.spyOn(api, 'get' | 'post')` (`api` từ `@/services/api/client`) và `jest.spyOn(FormData.prototype, 'append')`.
- `jest.mock('expo-image-picker', () => ({ requestCameraPermissionsAsync: jest.fn(), launchCameraAsync: jest.fn(), launchImageLibraryAsync: jest.fn() }))` đặt **trong file test**.
- `jest.mock('expo-router', ...)` cung cấp `router.push`, `router.replace`, `router.back` (`jest.fn`), `useLocalSearchParams` (mặc định `{}`), `Redirect`.
- Mỗi test bọc trong `QueryClientProvider` với `new QueryClient({ defaultOptions: { queries: { retry: false } } })` và đặt `useSession.setState({ status: 'signedIn', user: … })`. `useComparePair.getState().clear()` trong `beforeEach`.
- Lỗi API giả là `AxiosError` có `response = { status, data: { error: { code, message, details, request_id } } }`. Lỗi mạng là `AxiosError` không có `response`.
- Bấm qua `getByLabelText(<nhãn>)` hoặc `getByRole('button', { name })`. Cuộn hết danh sách bằng `fireEvent(getByTestId(<testID>), 'endReached')`.
- **Dữ liệu giả** (theo seed demo, `95_test_media_reports.sql`):
  - **me demo**: `id "5eed0000-0000-4000-8000-000000000003"`, `unit_system "metric"`, `roles ["user"]`, `permissions` có `progress_photo:manage_own`, `body_metric:manage_own`, `workout:manage_own`.
  - **me other**: như demo nhưng `unit_system "imperial"`.
  - **me editor**: `roles ["content_editor"]`, `permissions ["exercise:read","exercise:manage","media:upload"]`.
  - **P-side**: `{ id "p-side", angle "side", capture_source "library", taken_at "2026-11-26T02:00:00Z", taken_date "2026-11-26", note null, processing_status "processing", original_media_id "m-side-o", watermarked_media_id null, thumbnail_media_id null, measurement_id "ms-6", measured_at "2026-11-25T23:30:00Z", weight_kg 70, body_fat_pct 18.4, created_at "2026-11-26T02:00:05Z" }`.
  - **P-w06**: `{ id "p-w06", angle "front", capture_source "camera", taken_at "2026-11-26T01:00:00Z", taken_date "2026-11-26", note "Tuần 6", processing_status "completed", original_media_id "m-w06-o", watermarked_media_id "m-w06-wm", thumbnail_media_id "m-w06-th", weight_kg 70, body_fat_pct 18.4, … }`.
  - **P-w00**: `{ id "p-w00", angle "front", capture_source "camera", taken_at "2026-10-15T01:00:00Z", taken_date "2026-10-15", note null, processing_status "completed", original_media_id "m-w00-o", watermarked_media_id "m-w00-wm", thumbnail_media_id "m-w00-th", weight_kg 72.4, body_fat_pct 20, … }`.
  - **P-fail**: `{ id "p-fail", angle "back", capture_source "library", taken_at "2026-09-03T00:30:00Z", taken_date "2026-09-03", processing_status "failed", original_media_id "m-fail-o", watermarked_media_id null, thumbnail_media_id null, measurement_id null, measured_at null, weight_kg 53, body_fat_pct null, … }`.
  - **c-1**: `{ id "c-1", title "6 tuần giảm mỡ", before P-w00, after P-w06, created_at "2026-11-26T01:05:00Z" }`. **c-2**: `{ id "c-2", title null, before P-w00, after P-side, created_at "2026-11-26T03:00:00Z" }`.
  - `getMedia(id)` mặc định trả `{ id, mime_type "image/jpeg", size_bytes 42000, width_px 300, height_px 400, duration_ms null, url "/api/v1/media/" + id + "/content", url_expires_at null, created_at "2026-11-26T01:00:05Z" }`.
  - **ASSET-JPG**: `{ uri "file:///cache/a.jpg", mimeType "image/jpeg", fileName "a.jpg", fileSize 2000000, width 1200, height 1600 }`.
  - Trang rỗng: `{ data: [], pagination: { next_cursor: null, has_more: false } }`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FEGAL-01 | `gallery-utils.ts`: nhãn, chú thích, nhóm tháng | `angleLabel` với `front`, `side`, `back`. `statusLabel` với `queued`, `processing`, `failed`, `cancelled`, `completed`. `photoCaption(P-w06, "metric")`, `(P-w00, "metric")`, `(P-w06, "imperial")`, `(P-w00, "imperial")`, `(P-fail, "metric")`, `(P-fail` với `weight_kg null`, `"metric")`, `(P-w06, null)`. `groupPhotosByMonth([P-side, P-w06, P-w00, P-fail])`, `groupPhotosByMonth([])` | `"Mặt trước"`, `"Mặt bên"`, `"Mặt sau"`; `"Đang xử lý"`, `"Đang xử lý"`, `"Xử lý lỗi"`, `"Đã huỷ"`, `""`. Chú thích lần lượt: `"26/11/2026 · 70 kg · 18,4% mỡ"`, `"15/10/2026 · 72,4 kg · 20% mỡ"`, `"26/11/2026 · 154,3 lb · 18,4% mỡ"`, `"15/10/2026 · 159,6 lb · 20% mỡ"`, `"03/09/2026 · 53 kg"`, `"03/09/2026"`, `"26/11/2026 · 70 kg · 18,4% mỡ"`. Nhóm: 3 phần tử, `key` lần lượt `"2026-11"`, `"2026-10"`, `"2026-09"`; `title` lần lượt `"Tháng 11/2026"`, `"Tháng 10/2026"`, `"Tháng 9/2026"`; `data[0]` là `[P-side, P-w06]` đúng thứ tự. `[]` → `[]` |
| FEGAL-02 | `gallery-utils.ts`: chọn ảnh, tham số, URL, tệp | `orderPair(P-w06, P-w00)`, `orderPair(P-w06, P-side)`, `orderPair(P-w06, {...P-w00, taken_at: P-w06.taken_at})`. `toggleSelection([], "a")`, `(["a"], "b")`, `(["a","b"], "c")`, `(["a","b"], "a")`. `buildPhotoListParams(null)`, `("side", "c-2")`. `resolveMediaUrl("/api/v1/media/m1/content", "http://10.0.0.5:8000/api/v1")`, cùng url với base `"http://10.0.0.5:8000/api/v1/"`, `("https://s3.test/k?X-Amz-Signature=x", …)`, `("")`, `("abc")`. `pickFullMediaId(P-w06)`, `(P-side)`. `positionFromTouch(75, 300)`, `(-10, 300)`, `(400, 300)`, `(10, 0)`. `validateAsset` với: ASSET-JPG; `{ uri "file:///b.png", mimeType null, fileName "B.PNG" }`; `{ uri "file:///IMG_1.heic", mimeType "image/heic", fileName "IMG_1.heic" }`; `{ uri "file:///x", mimeType null, fileName null }`; ASSET-JPG với `fileSize 10485761`; với `fileSize 10485760`. `buildUploadFile(ASSET-JPG)`, `buildUploadFile({ uri "file:///cache/b.png", mimeType "image/png", fileName null })` | `{ before: P-w00, after: P-w06 }`; `{ before: P-w06, after: P-side }`; `null`. `["a"]`, `["a","b"]`, `["a","b"]`, `["b"]`. `{ limit: 30 }` (đúng 1 key); `{ limit: 30, angle: "side", cursor: "c-2" }`. `"http://10.0.0.5:8000/api/v1/media/m1/content"` (cả 2 base); URL S3 giữ nguyên; `null`; `null`. `"m-w06-wm"`; `"m-side-o"`. `0.25`, `0`, `1`, `0.5`. `validateAsset`: `null`; `null`; `"Chỉ hỗ trợ ảnh JPEG hoặc PNG"`; `"Chỉ hỗ trợ ảnh JPEG hoặc PNG"`; `"Ảnh vượt quá 10 MB"`; `null`. `buildUploadFile`: `{ uri: "file:///cache/a.jpg", name: "a.jpg", type: "image/jpeg" }`; `{ uri: "file:///cache/b.png", name: "progress.png", type: "image/png" }` |
| FEGAL-03 | `src/services/progress-gallery.ts` | `jest.spyOn(api, "get"/"post")` trả `{ data: X }`; `jest.spyOn(FormData.prototype, "append")`. Gọi lần lượt: `listProgressPhotos({ limit: 30, angle: "side", cursor: "c-2" })`; `uploadProgressPhoto({ file: { uri: "file:///cache/a.jpg", name: "a.jpg", type: "image/jpeg" }, angle: "front", capture_source: "library", note: "  Tuần 7  " })`; `uploadProgressPhoto(` như trên nhưng `note: "   "` `)`; `listPhotoComparisons({ limit: 20, cursor: "c-9" })`; `createPhotoComparison({ before_photo_id: "p-w00", after_photo_id: "p-w06", title: "6 tuần" })`; `getMedia("m-w06-th")` | `api.get("/progress-photos", { params: { limit: 30, angle: "side", cursor: "c-2" } })`. Upload lần 1: `append` được gọi đúng 4 lần, theo thứ tự `["file", { uri: "file:///cache/a.jpg", name: "a.jpg", type: "image/jpeg" }]`, `["angle", "front"]`, `["capture_source", "library"]`, `["note", "Tuần 7"]`; `api.post` nhận `("/progress-photos", <instance FormData>, { headers: { "Content-Type": "multipart/form-data" }, timeout: 60000 })`. Upload lần 2: `append` đúng 3 lần, không có `"note"`. `api.get("/photo-comparisons", { params: { limit: 20, cursor: "c-9" } })`; `api.post("/photo-comparisons", { before_photo_id: "p-w00", after_photo_id: "p-w06", title: "6 tuần" })`; `api.get("/media/m-w06-th")`. Mỗi hàm trả đúng `X` (không `.data.data`) |
| FEGAL-04 | Lưới ảnh: tải và lỗi (`GalleryScreen`) | (a) `getMe` không bao giờ resolve. (b) `getMe` trả demo, `listProgressPhotos` không bao giờ resolve. (c) `getMe` trả demo; `listProgressPhotos` lần 1 reject lỗi mạng, lần 2 trả `[P-w06]`; bấm "Thử lại". (d) `getMe` lần 1 reject lỗi mạng, lần 2 trả demo; bấm "Thử lại" | (a), (b): có `getByLabelText("Đang tải...")`. (c) hiện "Không kết nối được máy chủ" và nút "Thử lại"; sau khi bấm thì có ô `"Ảnh 26/11/2026, Mặt trước"`; `listProgressPhotos` được gọi 2 lần. (d) hiện "Không kết nối được máy chủ"; sau khi bấm thì `getMe` được gọi 2 lần và `listProgressPhotos` được gọi |
| FEGAL-05 | Lưới ảnh: dữ liệu, nhóm tháng, thumbnail | (a) `getMe` trả demo, `listProgressPhotos` trả `[P-side, P-w06, P-w00, P-fail]`, `has_more false`. (b) Như (a) nhưng `getMe` trả other | `listProgressPhotos` lần đầu được gọi với đúng `{ limit: 30 }`. (a) Có "Tháng 11/2026", "Tháng 10/2026", "Tháng 9/2026", và "Tháng 11/2026" đứng trước "Tháng 10/2026" trong cây render. Có 4 ô với `accessibilityLabel` "Ảnh 26/11/2026, Mặt bên", "Ảnh 26/11/2026, Mặt trước", "Ảnh 15/10/2026, Mặt trước", "Ảnh 03/09/2026, Mặt sau". `"26/11/2026 · 70 kg · 18,4% mỡ"` xuất hiện 2 lần; có `"15/10/2026 · 72,4 kg · 20% mỡ"` và `"03/09/2026 · 53 kg"`. "Đang xử lý" 1 lần, "Xử lý lỗi" 1 lần. `getMedia` được gọi với `"m-w06-th"` và `"m-w00-th"`, không được gọi với `"m-side-o"`, `"m-fail-o"` hay bất kỳ `*-wm`/`*-o` nào. Có ít nhất 2 phần tử `"Chưa có ảnh"` (ô không có thumbnail). (b) Có `"26/11/2026 · 154,3 lb · 18,4% mỡ"`; `queryByText("26/11/2026 · 70 kg · 18,4% mỡ")` là `null` |
| FEGAL-06 | Lưới ảnh: lọc góc chụp và trạng thái rỗng | `getMe` trả demo. (a) `listProgressPhotos` trả `[P-side, P-w06]`; bấm Chip "Mặt bên". (b) `listProgressPhotos` luôn trả trang rỗng; xem với "Tất cả", rồi bấm "Mặt sau" | Ban đầu Chip "Tất cả" có `accessibilityState.selected = true`. (a) Có lần gọi `listProgressPhotos` với đúng `{ limit: 30, angle: "side" }`; Chip "Mặt bên" `selected = true`, "Tất cả" `selected = false`. (b) Hiện "Chưa có ảnh tiến độ" và nút "Thêm ảnh mới"; `queryByLabelText("So sánh")` là `null`. Sau khi bấm "Mặt sau": hiện "Chưa có ảnh ở góc chụp này" |
| FEGAL-07 | Lưới ảnh: phân trang | `getMe` trả demo. `listProgressPhotos` trang 1: `[P-side, P-w06]`, `pagination { next_cursor: "c-2", has_more: true }`; trang 2: `[P-w00]`, `has_more false`. Gọi `endReached` trên `progress-photo-list` 2 lần (chờ trang 2 xong giữa 2 lần) | Lần gọi 1 với `{ limit: 30 }` (không có `cursor`); lần gọi 2 với `{ limit: 30, cursor: "c-2" }`; không có lần gọi thứ 3. Sau trang 2 thì hiện "Tháng 10/2026" và ô "Ảnh 15/10/2026, Mặt trước" |
| FEGAL-08 | Lưới ảnh: permission | (a) `getMe` trả editor. (b) `getMe` trả demo, `listProgressPhotos` reject 403 `permission_denied` | (a) Hiện "Bạn không có quyền xem nhật ký ảnh"; `listProgressPhotos` và `getMedia` không được gọi; `queryByLabelText("Thêm ảnh mới")` là `null`. (b) Hiện "Bạn không có quyền thực hiện thao tác này" |
| FEGAL-09 | Lưới ảnh: chọn 2 ảnh và so sánh | `getMe` trả demo, `listProgressPhotos` trả `[P-side, P-w06, P-w00]`. (a) Bấm lần lượt ô P-w06, ô P-w00, ô P-side; rồi bấm "So sánh". (b) Render lại; bấm ô P-w06, bấm lại ô P-w06. (c) `listProgressPhotos` trả `[P-w06, {...P-w00, id: "p-dup", taken_at: P-w06.taken_at}]`; chọn cả hai, bấm "So sánh" | Ban đầu: hiện "Chọn 2 ảnh để so sánh"; nút "So sánh" disabled (`toBeDisabled`). (a) Sau ô 1: "Đã chọn 1/2", ô P-w06 có `selected = true`. Sau ô 2: "Đã chọn 2/2", nút "So sánh" enabled. Sau ô 3: vẫn "Đã chọn 2/2", ô P-side có `selected = false`. Bấm "So sánh": `useComparePair.getState()` khớp `{ before: P-w00, after: P-w06, comparisonId: null, title: null }`; `router.push` được gọi 1 lần với `"/progress/compare"`. (b) Hiện lại "Chọn 2 ảnh để so sánh", ô P-w06 `selected = false`. (c) Hiện "Hai ảnh phải chụp ở hai thời điểm khác nhau"; `router.push` không được gọi |
| FEGAL-10 | Lưới ảnh: điều hướng và lối vào | (a) Lưới ảnh với dữ liệu như FEGAL-05; bấm lần lượt "Thêm ảnh mới", "Cặp so sánh đã lưu", "Quay lại". (b) Render `ProgressGalleryEntry` với `getMe` trả demo, bấm "Nhật ký ảnh". (c) `ProgressGalleryEntry` với `getMe` trả editor | (a) `router.push` lần lượt với `"/progress/new"`, `"/progress/comparisons"`; `router.back` được gọi. (b) Hiện "Ảnh vóc dáng và so sánh Before/After"; `router.push("/progress")`. (c) `queryByLabelText("Nhật ký ảnh")` là `null` |
| FEGAL-11 | Thêm ảnh: chụp bằng camera (`AddPhotoScreen`) | `getMe` trả demo. (a) `requestCameraPermissionsAsync` trả `{ granted: false }`; bấm "Chụp ảnh trực tiếp". (b) Trả `{ granted: true }`; `launchCameraAsync` trả `{ canceled: true, assets: null }`; bấm "Chụp ảnh trực tiếp". (c) `launchCameraAsync` trả `{ canceled: false, assets: [ASSET-JPG] }`; bấm "Chụp ảnh trực tiếp" | Ban đầu có 2 nút "Chụp ảnh trực tiếp", "Tải ảnh từ thư viện"; không có "Lưu vào nhật ký". (a) Hiện "Cần quyền truy cập camera để chụp ảnh"; `launchCameraAsync` không được gọi. (b) `launchCameraAsync` được gọi đúng 1 lần với `{ mediaTypes: ["images"], quality: 0.8, exif: false }`; vẫn không có "Lưu vào nhật ký". (c) Có `getByLabelText("Ảnh xem trước")`, nút "Lưu vào nhật ký", "Chọn ảnh khác", ô "Ghi chú"; Chip "Mặt trước" `selected = true`. Bấm "Chọn ảnh khác" thì quay lại 2 nút chọn nguồn |
| FEGAL-12 | Thêm ảnh: chọn từ thư viện, ảnh không hợp lệ | `getMe` trả demo. `launchImageLibraryAsync` lần lượt trả `assets: [{ uri "file:///IMG_1.heic", mimeType "image/heic", fileName "IMG_1.heic", fileSize 3000000 }]`; `assets: [{ ...ASSET-JPG, fileSize: 10485761 }]`; mỗi lần bấm "Tải ảnh từ thư viện". (d) `getMe` trả editor | `requestCameraPermissionsAsync` không được gọi; `launchImageLibraryAsync` được gọi với `{ mediaTypes: ["images"], quality: 0.8, exif: false }`. Lần lượt hiện "Chỉ hỗ trợ ảnh JPEG hoặc PNG" và "Ảnh vượt quá 10 MB"; không có "Ảnh xem trước"; `uploadProgressPhoto` không được gọi. (d) Hiện "Bạn không có quyền xem nhật ký ảnh"; không có nút "Chụp ảnh trực tiếp" |
| FEGAL-13 | Thêm ảnh: lưu thành công | `getMe` trả demo; spy `invalidateQueries`. (a) Thư viện trả ASSET-JPG; bấm Chip "Mặt bên"; nhập Ghi chú `"  Tuần 7 "`; `uploadProgressPhoto` trả promise tự điều khiển; bấm "Lưu vào nhật ký" 2 lần khi còn chờ, rồi resolve `{ ...P-side, id: "p-new" }`. (b) Camera (`granted: true`) trả ASSET-JPG; không đổi góc, Ghi chú trống; bấm "Lưu vào nhật ký"; resolve `{ ...P-w06, id: "p-new2", processing_status: "failed" }`. (c) Ghi chú 501 ký tự `"a"`; bấm "Lưu vào nhật ký" | (a) `uploadProgressPhoto` được gọi đúng 1 lần với đúng `{ file: { uri: "file:///cache/a.jpg", name: "a.jpg", type: "image/jpeg" }, angle: "side", capture_source: "library", note: "Tuần 7" }` (không có `taken_at`). Sau khi resolve: `invalidateQueries` được gọi với `queryKey ["progress-photos"]`; `router.back()` được gọi 1 lần. (b) Gọi với đúng `{ file: {…như trên}, angle: "front", capture_source: "camera" }` (không có key `note`); `router.back()` được gọi. (c) Hiện "Ghi chú tối đa 500 ký tự"; `uploadProgressPhoto` không được gọi |
| FEGAL-14 | Thêm ảnh: lỗi server | Ảnh ASSET-JPG từ thư viện. `uploadProgressPhoto` reject lần lượt: (1) 422 `validation_error`, `message "Dữ liệu gửi lên không hợp lệ"`, `details=[{ field: "file", message: "Ảnh phải là JPEG hoặc PNG", code: "value_error" }]`; (2) 422 với `details=[{ field: "note", message: "Ghi chú quá dài", code: "string_too_long" }]`; (3) 422 với `details=[{ field: "taken_at", message: "Thời điểm chụp không hợp lệ", code: "value_error" }]`; (4) 503 `service_unavailable`, `details=[{ field: "storage", message: "x", code: "down" }]`; (5) 403 `permission_denied`; (6) lỗi mạng | Lần lượt hiện: (1) "Ảnh phải là JPEG hoặc PNG"; (2) "Ghi chú quá dài" nằm trong `getByTestId("field-Ghi chú")`; (3) "Dữ liệu gửi lên không hợp lệ"; (4) "Kho lưu trữ ảnh đang gián đoạn, vui lòng thử lại sau"; (5) "Bạn không có quyền thực hiện thao tác này"; (6) "Không kết nối được máy chủ". Mọi ca: `router.back` không được gọi; "Ảnh xem trước" vẫn hiện; bấm "Lưu vào nhật ký" lần nữa thì `uploadProgressPhoto` được gọi lại |
| FEGAL-15 | Component `ComparisonSlider` | (a) `<ComparisonSlider beforeUri="file:///b.jpg" afterUri="file:///a.jpg" />`. Lấy `s = getByLabelText("Thanh trượt so sánh")`. `fireEvent(s, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 400 } } })`; `fireEvent(s, "responderMove", { nativeEvent: { locationX: 75, locationY: 10 } })`; rồi `locationX: 400`; rồi `fireEvent(s, "accessibilityAction", { nativeEvent: { actionName: "decrement" } })`; rồi `increment` 2 lần. (b) `<ComparisonSlider beforeUri={null} afterUri={null} initialPosition={0.3} />` | (a) `s.props.accessibilityRole === "adjustable"`; ban đầu `accessibilityValue` là `{ min: 0, max: 100, now: 50 }`. Sau `locationX 75`: `now = 25`; sau `400`: `now = 100`; sau `decrement`: `now = 90`; sau 2 lần `increment`: `now = 100`. Có chữ "Trước" và "Sau". (b) Render không lỗi; `now = 30`; có ít nhất 2 phần tử `"Chưa có ảnh"` |
| FEGAL-16 | So sánh: hiển thị và lưu cặp (`CompareScreen`) | `getMe` trả demo; spy `invalidateQueries`. (a) Store rỗng. (b) `setPair({ before: P-w00, after: P-w06, comparisonId: null, title: null })`; nhập "Tiêu đề" `"6 tuần giảm mỡ"`; `createPhotoComparison` trả promise tự điều khiển; bấm "Lưu cặp so sánh" 2 lần, rồi resolve c-1. (c) `setPair({ before: P-w06, after: P-side, comparisonId: null, title: null })`; Tiêu đề trống; bấm "Lưu cặp so sánh"; resolve `{ ...c-2, id: "c-3", before: P-w06 }` | (a) Hiện "Chưa chọn ảnh để so sánh"; bấm "Quay lại" thì gọi `router.back()`; `getMedia` không được gọi. (b) Hiện `"15/10/2026 · 72,4 kg · 20% mỡ"` và `"26/11/2026 · 70 kg · 18,4% mỡ"`; có `getByLabelText("Thanh trượt so sánh")`. `getMedia` được gọi với `"m-w00-wm"` và `"m-w06-wm"`. `createPhotoComparison` được gọi đúng 1 lần với đúng `{ before_photo_id: "p-w00", after_photo_id: "p-w06", title: "6 tuần giảm mỡ" }`. Sau khi resolve: hiện "Đã lưu cặp so sánh"; `queryByLabelText("Lưu cặp so sánh")` là `null`; `invalidateQueries` được gọi với `queryKey ["photo-comparisons"]`; `useComparePair.getState().comparisonId === "c-1"`. (c) `getMedia` được gọi với `"m-w06-wm"` và `"m-side-o"`; `createPhotoComparison` được gọi với đúng `{ before_photo_id: "p-w06", after_photo_id: "p-side" }` (không có key `title`) |
| FEGAL-17 | So sánh: lỗi và cặp đã lưu | `getMe` trả demo; `setPair({ before: P-w00, after: P-w06, comparisonId: null, title: null })`. `createPhotoComparison` reject lần lượt: (1) 409 `conflict`; (2) 422 `validation_error`, `details=[{ field: "title", message: "Tiêu đề quá dài", code: "string_too_long" }]`; (3) 422 `validation_error`, `message "Dữ liệu gửi lên không hợp lệ"`, `details=[{ field: "after_photo_id", message: "Ảnh không dùng được", code: "value_error" }]`; (4) lỗi mạng. (5) Nhập Tiêu đề 101 ký tự `"b"` rồi bấm lưu. (6) Render lại với `setPair({ before: P-w00, after: P-w06, comparisonId: "c-1", title: "6 tuần giảm mỡ" })` | Lần lượt hiện: (1) "Cặp ảnh này đã được lưu trước đó"; (2) "Tiêu đề quá dài" nằm trong `getByTestId("field-Tiêu đề")`; (3) "Dữ liệu gửi lên không hợp lệ"; (4) "Không kết nối được máy chủ"; (5) "Tiêu đề tối đa 100 ký tự", `createPhotoComparison` không được gọi thêm. Ca (1)–(4): nút "Lưu cặp so sánh" vẫn hiện và bấm lại được; `comparisonId` vẫn `null`. (6) Hiện "6 tuần giảm mỡ"; `queryByLabelText("Lưu cặp so sánh")` và `queryByLabelText("Tiêu đề")` đều là `null` |
| FEGAL-18 | Cặp so sánh đã lưu: trạng thái (`ComparisonsScreen`) | (a) `getMe` trả demo, `listPhotoComparisons` không bao giờ resolve. (b) Lần 1 reject lỗi mạng, lần 2 trả `[c-1]`; bấm "Thử lại". (c) Trả trang rỗng. (d) Reject 403 `permission_denied`. (e) `getMe` trả editor. Bấm "Quay lại" | (a) Có `getByLabelText("Đang tải...")`. (b) Hiện "Không kết nối được máy chủ" và "Thử lại"; sau khi bấm thì hiện "6 tuần giảm mỡ"; `listPhotoComparisons` được gọi 2 lần. (c) Hiện "Chưa có cặp so sánh nào". (d) Hiện "Bạn không có quyền thực hiện thao tác này". (e) Hiện "Bạn không có quyền xem nhật ký ảnh"; `listPhotoComparisons` không được gọi. "Quay lại" gọi `router.back()` |
| FEGAL-19 | Cặp so sánh đã lưu: dữ liệu, phân trang, mở so sánh | `getMe` trả demo. `listPhotoComparisons` trang 1: `[c-1]`, `pagination { next_cursor: "c-2", has_more: true }`; trang 2: `[c-2]`, `has_more false`. Gọi `endReached` trên `photo-comparison-list` 2 lần. Bấm thẻ "Xem so sánh 6 tuần giảm mỡ". Lặp lại trang 1 với `getMe` trả other | metric: hiện "6 tuần giảm mỡ", "15/10/2026 → 26/11/2026", "72,4 kg → 70 kg". Lần gọi 1 với `{ limit: 20 }` (không có `cursor`); lần gọi 2 với `{ limit: 20, cursor: "c-2" }`; không có lần gọi thứ 3. Sau trang 2 thì hiện "Không có tiêu đề" và có `getByLabelText("Xem so sánh Không có tiêu đề")`. Bấm thẻ c-1: `useComparePair.getState()` khớp `{ before: P-w00, after: P-w06, comparisonId: "c-1", title: "6 tuần giảm mỡ" }`; `router.push("/progress/compare")`. imperial: hiện "159,6 lb → 154,3 lb"; `queryByText("72,4 kg → 70 kg")` là `null` |
| FEGAL-20 | Hook `usePhotoMediaUrl` | `renderHook` trong `QueryClientProvider`. (a) `getMedia` trả mặc định cho `"m-w06-th"`. (b) `getMedia` trả `url "https://s3.test/users/demo/progress/w06.thumb.jpg?X-Amz-Signature=fake"`. (c) `getMedia` reject 404 `not_found`. (d) `mediaId = null` | (a) Kết quả cuối bằng `API_BASE_URL.replace(/\/api\/v1\/?$/, "") + "/api/v1/media/m-w06-th/content"`; `getMedia` được gọi đúng 1 lần với `"m-w06-th"`. (b) Kết quả là đúng chuỗi URL S3. (c) Kết quả là `null`, `getMedia` được gọi đúng 1 lần (không retry). (d) Kết quả `null`; `getMedia` không được gọi |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Thư viện mới: chỉ `expo-image-picker`** (`allow_new_dependencies: yes`).
   - Lý do: bước 1–2 của chức năng 4 bắt buộc chụp hoặc chọn ảnh từ thiết bị, mà `package.json` chưa có thư viện nào làm được việc này.
   - "Mô tả dự án" gợi ý `react-native-image-picker`. Đồ án dùng Expo dev build (`frontend-standards.md` §1), nên chọn `expo-image-picker`: cùng chức năng, là module chính thức của Expo, cài bằng `npx expo install` để khớp SDK 58.
   - Thanh trượt Before/After tự dựng bằng View và responder của React Native. KHÔNG thêm `react-native-image-slider-v2`: thư viện này là carousel, không phải thanh so sánh, và không cần thiết.
   - Không thêm thư viện nào khác. Trong jest, `expo-image-picker` được mock trong file test, vì `jest.setup.ts` là file core.
2. **Chỉ gọi endpoint của module** theo `modules.json` (`/progress-photos`, `/photo-comparisons`, `/media`), cộng `GET /auth/me` qua `useMe`. Mọi endpoint đều có trong `backend/app/api/v1/endpoints/gallery.py` và `media.py`. KHÔNG gọi `/body/*` hay `/dashboard`: số đo trên ảnh lấy từ `weight_kg`/`body_fat_pct` của `ProgressPhotoResponse`, do server tính.
3. **Mã lỗi** chỉ dùng mã đã đăng ký ở `Claude_api_respone.md` §10: `permission_denied`, `validation_error`, `conflict`, `service_unavailable`. `not_found` của `/media` KHÔNG được rẽ nhánh: mọi lỗi media đều chuyển sang hình dự phòng, nên đổi sang `media_not_found` sau này (Q1 của `be-media-delivery`) không làm hỏng module.
   - `network_error` là hằng nội bộ `NETWORK_ERROR` của `errors.ts`, không phải mã backend. Token (`token_*`, `account_disabled`) do `client.ts` (core) xử lý.
   - Rẽ nhánh theo `getErrorCode`/`toFormErrors`, KHÔNG so `message`.
4. **Upload.**
   - Gửi `multipart/form-data` với `file`, `angle`, `capture_source`, và `note` khi có, đúng `UploadProgressPhotoForm` của backend.
   - KHÔNG gửi `taken_at`: server mặc định là giờ hiện tại, và backend chặn `taken_at` ở tương lai.
   - Header `Content-Type: multipart/form-data` là header nội dung, không phải header xác thực. Quy định "module KHÔNG tự gắn header" của `frontend-standards.md` §3 nói về `Authorization`, phần đó do `client.ts` gắn.
   - `timeout` 60 giây chỉ cho request upload: backend đóng watermark ngay trong request (spec `progress-gallery` ý 4), nên 20 giây mặc định có thể không đủ.
   - Client chặn trước các ca chắc chắn bị 422: định dạng khác JPEG/PNG, file > 10 485 760 byte, `note` > 500, `title` > 100. Ngưỡng khớp spec `progress-gallery` ý 3, 8.
5. **Thứ tự Before/After** do client sắp bằng `orderPair`: ảnh chụp sớm hơn là Before. Lý do: backend trả 422 khi `before.taken_at ≥ after.taken_at` (spec `progress-gallery` ý 8). Hai ảnh cùng thời điểm bị chặn ngay ở client.
6. **URL media.**
   - `GET /media/{id}` trả `url` (`be-media-delivery` ý 5). S3 là presigned URL tuyệt đối, dùng nguyên. Local là đường dẫn tương đối, `resolveMediaUrl` ghép với gốc của `API_BASE_URL`.
   - `staleTime` 10 phút, ngắn hơn TTL 900 giây.
   - Lưới dùng `thumbnail_media_id` (ảnh nhỏ đã in thông số). So sánh dùng `watermarked_media_id`; chưa có ảnh watermark (đang xử lý hoặc lỗi) thì dùng `original_media_id`.
   - `fe-exercise-wiki` chưa merge, nên module tự có `getMedia`, `resolveMediaUrl` và `usePhotoMediaUrl` trong thư mục feature, cùng hành vi và cùng query key `['media', id]` với spec `fe-exercise-wiki` §2.3. Không import chéo thư mục của feature khác (Q6).
7. **Chuyển cặp ảnh giữa các màn** qua store `zustand` `useComparePair` trong `src/hooks/progress-gallery/`, không qua route params. Backend chưa có `GET /progress-photos/{id}` hay `GET /photo-comparisons/{id}` (Q1, Q2 của `progress-gallery`). Mở thẳng `/progress/compare` khi store rỗng thì hiện trạng thái rỗng.
8. **Lưu cặp so sánh là thao tác riêng** ("Lưu cặp so sánh"), không tự gọi khi bấm "So sánh". Lý do: bước 5 chỉ yêu cầu xem thanh trượt. Nếu tự lưu thì mỗi lần so sánh lại cùng cặp sẽ gặp 409 `conflict`.
9. **Lối vào từ tab Báo cáo.** `ReportScreen.tsx` thuộc `fe-dashboard`, hiện là màn giữ chỗ, và có thể đang được module khác viết lại. Module này chỉ cung cấp `ProgressGalleryEntry`, không sửa `ReportScreen` (Q1). Route `/progress` đã dùng được.
10. **Hiển thị.**
    - Cân nặng theo `unit_system` (`formatWeight`, `null` coi như metric), % mỡ 1 chữ số thập phân, ngày `dd/mm/yyyy` bằng `formatDate` trên chuỗi `taken_date` (đã theo múi giờ user, do server tính). Nhóm tháng xử lý bằng chuỗi, không qua `Date`, để không lệch múi giờ (`frontend-standards.md` §3, §4).
    - KHÔNG tự tính chênh lệch cân nặng (doc 05 §2.2: số dẫn xuất lấy từ server).
    - Giữ nguyên thứ tự server trả.
11. **Quyền** (doc 04 §7 ý 7; `01_rbac.sql`): cả 4 endpoint gallery cần `progress_photo:manage_own`; `/media` chỉ cần đăng nhập và là chủ sở hữu. Thiếu quyền thì ẩn chức năng và không gọi API.
12. **Dùng lại, không viết lại**: `useMe`, `formatNumber`, `formatDate`, `formatWeight`, `toFormErrors`, `PERMISSION_DENIED_MESSAGE`, `screenErrorMessage`, `getErrorMessage`, `Page<T>`, `API_BASE_URL` và các component chung ở mục 1.
13. Không sửa file core, không sửa component chung có sẵn. Nếu thấy bắt buộc phải sửa core (vd cấu hình plugin camera, gắn header cho ảnh) thì dừng lại và báo, không tự sửa.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Gắn lối vào "Nhật ký ảnh" vào tab Báo cáo: owner `fe-dashboard` thêm `<ProgressGalleryEntry />` vào `ReportScreen.tsx` (một dòng import, một dòng render) sau khi cả hai module merge, hay cho phép module này sửa `ReportScreen`? Q3 của `fe-dashboard` đang chờ đúng việc này.
- **Q2.** `expo-image-picker` cần khai báo plugin trong `app.json`/`app.config.ts` (file core, owner `fe-core`) để có chuỗi xin quyền camera và thư viện trên iOS (`NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`) và quyền `CAMERA` trên Android. Đề xuất thêm `["expo-image-picker", { "cameraPermission": "Cho phép ứng dụng dùng camera để chụp ảnh tiến độ", "photosPermission": "Cho phép ứng dụng chọn ảnh tiến độ từ thư viện" }]` rồi build lại dev build.
- **Q3.** Ảnh ở chế độ `STORAGE_BACKEND=local`: `url` là `/api/v1/media/{id}/content` và cần header Bearer, nhưng module không được đọc token hay gắn header (`frontend-standards.md` §3), nên khi dev ảnh không hiện. Câu hỏi này trùng Q1 của `fe-exercise-wiki`. Đề xuất `fe-core` thêm `authImageSource(url)` vào `src/services/api/`, hoặc chạy VM với `STORAGE_BACKEND=s3`.
- **Q4.** Ảnh chọn từ thư viện hiện lấy thời điểm chụp là lúc tải lên. Có cần gửi `taken_at` theo ngày chụp gốc (EXIF `DateTimeOriginal`, phải bật `exif: true`), hoặc cho người dùng chọn ngày không? Nếu có thì thêm ô chọn ngày và TC mới.
- **Q5.** Ảnh HEIC trên iOS: module đang chặn ở client ("Chỉ hỗ trợ ảnh JPEG hoặc PNG"), và với `quality < 1` picker thường đã trả JPEG. Nếu thử trên máy thật vẫn ra HEIC, nhóm muốn thêm `preferredAssetRepresentationMode: 'compatible'` cho picker, hay backend hỗ trợ HEIC (Q6 của `progress-gallery`)?
- **Q6.** `getMedia`, `resolveMediaUrl` và hook URL media đang có ở cả module này và `fe-exercise-wiki`. Sau khi cả hai merge, có gộp vào một chỗ dùng chung (vd `src/services/media.ts` và `src/hooks/media/useMediaUrl.ts`) bằng một module dọn dẹp không?
- **Q7.** Xem ảnh đơn toàn màn, sửa ghi chú hay góc chụp, xoá ảnh và xoá cặp so sánh cần backend đăng ký `progress_photo_not_found` và `photo_comparison_not_found` ở §10 (Q1, Q2 của `progress-gallery`). Khi có, sẽ chạy thêm một vòng FE.
