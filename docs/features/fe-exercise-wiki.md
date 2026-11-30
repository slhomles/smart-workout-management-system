---
module: fe-exercise-wiki
branch: feat/add-exercise-explore-screens
commit_scope: fe-exercise-wiki
owner: member2
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE Khám phá: thư viện bài tập (tìm kiếm, lọc, chi tiết kỹ thuật, bài thay thế)

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module dựng tab **Khám phá** của app React Native (Expo). Đây là phần giao diện của **chức năng số 1, Exercise Wiki** trong "Mô tả dự án": một "từ điển bỏ túi" để người tập nắm kỹ thuật chuẩn và tìm bài thay thế khi máy đang bận. Kịch bản được phục vụ như sau:

| Bước (Mô tả dự án, mục 1) | Màn hình / thao tác trong module | API backend |
|---|---|---|
| 1. Khởi tạo tìm kiếm: hiện danh mục nhóm cơ, ô tìm kiếm và bộ lọc | Tab Khám phá: `SearchBar`, vòng tròn nhóm cơ, ô `FilterTile` thiết bị, `LevelChip` cấp độ | `GET /muscle-groups`, `GET /equipment`, `GET /exercises?q=` |
| 2. Lọc đa điều kiện (nhóm cơ chính/phụ, thiết bị sẵn có, độ khó); kết quả sắp theo độ khó | Chọn bộ lọc, danh sách `ListItem` cuộn vô hạn (thứ tự giữ nguyên như server trả) | `GET /exercises` |
| 3. Xem chi tiết kỹ thuật: GIF minh hoạ, các bước, lỗi sai thường gặp | Màn chi tiết `DetailSheet` | `GET /exercises/{id_or_slug}`, `GET /media/{media_id}` |
| 4. Tìm bài thay thế khi thiết bị đang có người dùng | Mục "Bài tập thay thế": đánh dấu thiết bị đang bận, xem gợi ý | `GET /exercises/{id_or_slug}/alternatives` |
| 5. "Thêm vào lịch tập" | **Ngoài phạm vi** (mục 3, Q3) | — |

Ngoài ra màn chi tiết có nút "Tập với AI", chỉ hiện khi bài có `supports_ai_tracking = true` (`frontend-standards.md` §8.3; ghi chú trong `modules.json`).

Hiện trạng code (đã kiểm tra; `fe-core`, `fe-auth` đã merge; backend `exercise-wiki` (PR #18) và `be-media-delivery` đã có endpoint trong `backend/app/api/v1/endpoints/catalog.py`, `media.py`):
- `src/screens/exercise-wiki/ExploreScreen.tsx` mới là màn **giữ chỗ**. Route `src/app/(tabs)/explore.tsx` (`/explore`) đã có.
- Đã có sẵn và dùng lại (KHÔNG viết lại):
  - core, chỉ dùng, KHÔNG sửa: `src/services/api/client.ts` (`api`, `API_BASE_URL`), `src/services/api/errors.ts` (`getErrorCode`, `getErrorMessage`, `NETWORK_ERROR`), `src/styles/theme.ts` (`levelColors`, `LevelCode`, `useTheme`, `spacing`, `radius`, `sizes`);
  - hook và kiểu: `src/hooks/auth/useMe.ts` (`useMe`), `src/types/page.ts` (`Page<T>`), `src/types/auth.ts` (`Me`);
  - tiện ích: `src/utils/format.ts` (`formatNumber`); `src/screens/profile/screen-error.ts` (`screenErrorMessage`); `src/screens/auth/form-errors.ts` (`PERMISSION_DENIED_MESSAGE`);
  - component chung `src/components/common/`: `Screen`, `ScreenHeader`, `SearchBar`, `SectionHeader`, `Chip`, `LevelChip`, `FilterTile`, `ListItem`, `MediaThumb`, `DifficultyBolts`, `DetailSheet`, `GradientButton`, `AppText`, `LoadingState`, `ErrorState`, `EmptyState`;
  - mẫu layout Stack có chặn đăng nhập: `src/app/account/_layout.tsx`.
- **Chưa có**: `MuscleHeatmap` (do `fe-workout` dựng), `shared/constants/pose-rules.json` và `hasAiRules` (do `fe-pose-logic` làm), route camera AI (do `fe-ai-trainer` làm).

## 2. Phạm vi

### 2.1. Màn hình (theo `frontend-standards.md` §8.3, dòng "Khám phá")

| Màn hình (file trong `src/screens/`) | Route (`src/app/`) | Ảnh mẫu (`docs/ui-refs/home-workout/`) | Endpoint backend (qua `api`, base `/api/v1`) và quyền |
|---|---|---|---|
| Tab Khám phá `exercise-wiki/ExploreScreen.tsx` (thay màn giữ chỗ, được tách component con trong `exercise-wiki/`) | `(tabs)/explore.tsx` → `/explore` (đã có) | `06-explore-search.jpg`, `02-home-body-focus.jpg`, `05-home-body-focus-arms.jpg` | `GET /auth/me` (đăng nhập, qua `useMe`); `GET /exercises` (`exercise:read`); `GET /muscle-groups` (`muscle_group:read`); `GET /equipment` (`equipment:read`); `GET /media/{media_id}` (đăng nhập; media bài tập cần `exercise:read`) |
| Chi tiết bài tập `exercise-wiki/ExerciseDetailScreen.tsx` | `exercises/[slug].tsx` → `/exercises/{slug}` | `08-plan-detail.jpg` (bố cục `DetailSheet`), `04-home-stretch-goals.jpg` (danh sách trong thẻ) | `GET /exercises/{id_or_slug}`, `GET /exercises/{id_or_slug}/alternatives` (`exercise:read`); `GET /media/{media_id}` |

- Route trong `src/app/` chỉ là file mỏng `export { default } from '@/screens/exercise-wiki/...'` (`frontend-standards.md` §2).
- Thêm `src/app/exercises/_layout.tsx` giống hệt `src/app/account/_layout.tsx`: Stack `headerShown: false`, chuyển về `/login` khi `AUTH_REQUIRED && status === 'signedOut'`.
- Màn chi tiết đọc `slug` bằng `useLocalSearchParams<{ slug: string }>()`. Giá trị này truyền thẳng làm `id_or_slug` cho API (backend nhận cả id lẫn slug, doc 05 §2.4).

### 2.2. Luồng bắt buộc

**Quyền** (doc 04 §7 ý 7): chỉ dựa vào `me.permissions` của `useMe()`, không suy luận từ tên role.
- `useMe` đang tải: tab hiện `LoadingState`. `useMe` lỗi: `ErrorState` với `getErrorMessage(err)` và nút "Thử lại" (refetch `me`).
- Thiếu `exercise:read`: hiện `EmptyState` "Bạn không có quyền xem thư viện bài tập". KHÔNG gọi `searchExercises`, `listMuscleGroups`, `listEquipment`, `getMedia`.
- Thiếu `muscle_group:read`: ẩn mục "Nhóm cơ", không gọi `listMuscleGroups`. Thiếu `equipment:read`: ẩn mục "Thiết bị", không gọi `listEquipment`. Danh sách bài tập vẫn hoạt động.

**Tab Khám phá.** Dùng `Screen scroll={false}` và một `FlatList` (`testID="exercise-list"`). Phần bộ lọc nằm trong `ListHeaderComponent`, để không lồng `FlatList` trong `ScrollView`. Thứ tự:
1. `ScreenHeader` "Khám phá" (không truyền `streakDays`).
2. `SearchBar`, placeholder "Tìm bài tập, nhóm cơ, thiết bị...". Có nút "Huỷ" khi ô có chữ; bấm "Huỷ" thì xoá từ khoá.
   - Từ khoá được debounce `SEARCH_DEBOUNCE_MS = 300` ms bằng hook `useDebouncedValue`, rồi mới đưa vào tham số tìm kiếm.
3. Mục "Nhóm cơ": hàng cuộn ngang các **vòng tròn nhóm cơ**, mỗi nút gốc của `GET /muscle-groups` một vòng, theo đúng thứ tự server trả. Không hiện nhóm con (Q7).
   - Mỗi vòng là `Pressable` có `accessibilityRole="button"`, `accessibilityLabel` = `name`, `accessibilityState={{ selected }}`.
   - Chọn được nhiều vòng; bấm lần nữa để bỏ chọn.
   - Khi có ít nhất một nhóm cơ được chọn: hiện thêm `Chip` "Chỉ nhóm cơ chính" (bật/tắt, `accessibilityState.selected`).
4. Mục "Thiết bị": hàng cuộn ngang `FilterTile`, mỗi thiết bị của `listEquipment({ limit: 100 })` một ô, nhãn `name`, theo thứ tự server trả. Chọn được nhiều ô; ý nghĩa là "thiết bị sẵn có".
5. Mục "Cấp độ tối đa": 3 `LevelChip` theo thứ tự "Cơ bản" (`beginner`, hạng 1), "Trung cấp" (`intermediate`, hạng 2), "Nâng cao" (`advanced`, hạng 3).
   - Chọn tối đa một chip; bấm lần nữa để bỏ chọn.
   - Chip đang chọn ứng với `max_difficulty_rank` = hạng của nó (mục 6, ý 5).
6. `Chip` "Xoá bộ lọc": chỉ hiện khi có từ khoá hoặc bộ lọc nào đang bật. Bấm thì xoá từ khoá, nhóm cơ, "Chỉ nhóm cơ chính", thiết bị và cấp độ.
7. Danh sách kết quả: mỗi bài là một `ListItem`:
   - `title` = `name`, `meta` = `difficulty_name`, `difficultyRank` = `difficulty_rank`, `showArrow`;
   - `thumb` = `MediaThumb` size 96, `uri` lấy từ `useMediaUrl(thumbnail_media_id)`;
   - bấm vào thì `router.push('/exercises/' + slug)`.

**Tham số tìm kiếm.** `buildSearchParams(filters)` (mục 2.3) dựng tham số từ bộ lọc. `useExerciseSearch(params)` là `useInfiniteQuery`:
- `queryKey ['exercises', 'search', params]`;
- trang đầu gọi `searchExercises(params)`, các trang sau gọi `searchExercises({ ...params, cursor })`;
- `getNextPageParam = p => p.pagination.has_more ? p.pagination.next_cursor : undefined`.

`FlatList.onEndReached` gọi `fetchNextPage` chỉ khi `hasNextPage && !isFetchingNextPage`. Thứ tự hiển thị giữ nguyên thứ tự server trả (đã sắp theo độ khó). Client KHÔNG sắp lại.

**4 trạng thái của danh sách** (dữ liệu chính là `GET /exercises`):
- Đang tải: `LoadingState` (nhãn "Đang tải...").
- Lỗi: `ErrorState` với `screenErrorMessage(err)` và nút "Thử lại" (refetch). `permission_denied` hiện "Bạn không có quyền thực hiện thao tác này".
- Rỗng: `EmptyState` "Không tìm thấy bài tập phù hợp", dòng phụ "Thử từ khoá khác hoặc bỏ bớt bộ lọc".
- Có dữ liệu.

Bộ lọc tải độc lập với danh sách:
- Nhóm cơ hoặc thiết bị đang tải: hiện `LoadingState` nhỏ trong mục tương ứng.
- Nhóm cơ lỗi: hiện "Không tải được nhóm cơ" kèm nút "Tải lại nhóm cơ". Thiết bị lỗi: hiện "Không tải được thiết bị" kèm nút "Tải lại thiết bị".
- Danh sách bài tập vẫn hiện bình thường khi bộ lọc lỗi.

**Màn chi tiết** (`DetailSheet`, `onBack` = `router.back()`):
- `media` (phần trên) là `MediaThumb` (`size="100%"`, `aspectRatio` 4/3, `contentFit` giữ `contain` của component). `uri` = `useMediaUrl(pickHeroMedia(detail.media)?.media_id ?? null)`. Không có media, hoặc `getMedia` lỗi (bất kỳ mã nào), thì `MediaThumb` tự hiện khối gradient "Chưa có ảnh". KHÔNG hiện thông điệp lỗi cho media.
- Tấm nội dung, theo thứ tự:
  1. `name` (`title`), `name_en` (`meta`, khi khác null), `LevelChip` theo `difficulty.code` với `label = difficulty.name` (chỉ khi `code` là một trong 3 `LevelCode`), `DifficultyBolts rank={difficulty.rank}`, rồi `description` (khi khác null).
  2. `GradientButton` "Tập với AI": chỉ hiện khi `supports_ai_tracking === true`. Bấm thì `router.push('/ai-trainer/' + slug)` (mục 6, ý 7).
  3. "Nhóm cơ": các dòng theo `groupMusclesByRole`. Dòng "Cơ chính: …", "Cơ phụ: …", "Cơ ổn định: …" là tên nối bằng ", ", giữ thứ tự server trả. Vai trò nào rỗng thì không hiện dòng đó.
  4. "Thiết bị": một dòng `equipmentLine(detail.equipment)`.
  5. "Các bước thực hiện": mỗi bước một dòng `"{step_no}. {content}"`, theo thứ tự server trả.
  6. "Lỗi thường gặp" (ẩn cả mục nếu `mistakes = []`): mỗi lỗi hiện `title` (đậm), `description` (khi khác null), và `"Cách sửa: {correction_cue}"` (khi khác null).
  7. "Bài tập thay thế":
     - Dòng chữ "Thiết bị đang bận:". Theo sau là một `Chip` cho mỗi thiết bị có `is_optional = false`, nhãn `name`, bật/tắt, `accessibilityState.selected` = đang bận. Bài không có thiết bị bắt buộc thì ẩn dòng này.
     - Danh sách `useAlternatives(slug, busyIds)`, là `useInfiniteQuery`:
       - `queryKey ['exercises', 'alternatives', slug, busyIds]`, với `busyIds` là `equipment_id` đang bận, sắp tăng dần;
       - gọi `listAlternatives(slug, buildAlternativesParams(busyIds, cursor))`.
     - Mỗi bài là một `ListItem`: `title` = `name`, `meta` = `overlapLabel(muscle_overlap)`, `difficultyRank`, `badge` "Gợi ý" khi `is_curated`. Bấm thì `router.push('/exercises/' + slug)`.
     - `hasNextPage` thì hiện nút "Xem thêm bài thay thế" (gọi `fetchNextPage`).
     - Đang tải: `LoadingState` trong mục. Lỗi: `getErrorMessage(err)` kèm nút "Tải lại bài thay thế" trong mục; phần còn lại của màn vẫn hiện. Rỗng: "Chưa có bài thay thế phù hợp".
- **4 trạng thái của màn chi tiết** (dữ liệu chính là `GET /exercises/{slug}`, `queryKey ['exercises', 'detail', slug]`). Mọi trạng thái không phải "có dữ liệu" đều có nút "Quay lại" (`accessibilityLabel="Quay lại"`, gọi `router.back()`).
  - Đang tải: `LoadingState`.
  - Rỗng: `getErrorCode(err) === 'exercise_not_found'` (404). Hiện `EmptyState` "Không tìm thấy bài tập", dòng phụ "Bài tập không tồn tại hoặc đã bị gỡ". Không có nút "Thử lại".
  - Lỗi khác: `ErrorState` với `screenErrorMessage(err)` và nút "Thử lại" (refetch). `permission_denied` hiện "Bạn không có quyền thực hiện thao tác này".
  - Có dữ liệu.

### 2.3. Service, kiểu, hook, hàm thuần (tên cố định để test mock thống nhất)

| Hàm | File | Gọi | Trả về |
|---|---|---|---|
| `searchExercises(params)` | `src/services/exercise-wiki.ts` | `api.get('/exercises', { params, paramsSerializer: { indexes: null } })` | `Page<ExerciseSummary>` |
| `getExercise(idOrSlug)` | `src/services/exercise-wiki.ts` | `api.get('/exercises/' + encodeURIComponent(idOrSlug))` | `ExerciseDetail` |
| `listAlternatives(idOrSlug, params)` | `src/services/exercise-wiki.ts` | `api.get('/exercises/' + encodeURIComponent(idOrSlug) + '/alternatives', { params, paramsSerializer: { indexes: null } })` | `Page<ExerciseAlternative>` |
| `listMuscleGroups()` | `src/services/exercise-wiki.ts` | `api.get('/muscle-groups')` | `Page<MuscleGroup>` |
| `listEquipment(params)` | `src/services/exercise-wiki.ts` | `api.get('/equipment', { params })` | `Page<Equipment>` |
| `getMedia(mediaId)` | `src/services/exercise-wiki.ts` | `api.get('/media/' + mediaId)` | `MediaFile` |

- Mọi hàm trả `res.data`, không đọc `.data.data` (`Claude_api_respone.md` §1, §5).
- `paramsSerializer: { indexes: null }` là bắt buộc với tham số lặp. Nhờ nó Axios gửi `muscle_group_id=2&muscle_group_id=16`, đúng dạng FastAPI đọc (doc 05 §2.5), thay vì `muscle_group_id[]=2`.

Kiểu (`src/types/exercise-wiki.ts`, snake_case, khớp `backend/app/schemas/catalog.py` và `media.py`). ID danh mục là `number`; `media_id`/`thumbnail_media_id`/`image_media_id`/`MediaFile.id` là `string` (UUID); thời điểm là chuỗi ISO:
- `MuscleRole` = `'primary' | 'secondary' | 'stabilizer'`. `MediaRole` = `'thumbnail' | 'gif' | 'video' | 'image'`. `ExerciseCategory` = `'strength' | 'cardio' | 'stretching' | 'plyometric' | 'mobility'`. `MechanicType` = `'compound' | 'isolation'`. `ForceType` = `'push' | 'pull' | 'static'`. `JointType` = `'neck' | 'shoulder' | 'elbow' | 'wrist' | 'spine' | 'hip' | 'knee' | 'ankle'`.
- `ExerciseSummary`: `id`, `slug`, `name`, `name_en`, `category`, `difficulty_code`, `difficulty_name`, `difficulty_rank`, `thumbnail_media_id`.
- `Difficulty`: `id`, `code`, `name`, `rank`.
- `ExerciseMuscle`: `muscle_group_id`, `code`, `name`, `name_en`, `role`, `activation_ratio`.
- `ExerciseEquipment`: `equipment_id`, `code`, `name`, `name_en`, `is_optional`.
- `ExerciseInstruction`: `step_no`, `content`.
- `ExerciseMistake`: `id`, `code`, `title`, `description`, `correction_cue`, `at_risk_joint`, `is_ai_detectable`, `display_order`.
- `ExerciseMedia`: `media_id`, `media_role`, `is_primary`, `display_order`, `caption`, `mime_type`, `width_px`, `height_px`, `duration_ms`.
- `ExerciseDetail`: `id`, `slug`, `name`, `name_en`, `description`, `category`, `mechanic`, `force_type`, `is_unilateral`, `met_value`, `supports_ai_tracking`, `difficulty`, `muscles`, `equipment`, `instructions`, `mistakes`, `media`.
- `ExerciseAlternative`: `id`, `slug`, `name`, `difficulty_rank`, `is_curated`, `muscle_overlap`, `score`.
- `BodyRegion`: `id`, `code`, `name`. `MuscleGroup`: `id`, `code`, `name`, `name_en`, `parent_id`, `body_region` (`BodyRegion | null`), `heatmap_region_key`, `base_recovery_hours`, `display_order`, `description`, `children` (`MuscleGroup[]`).
- `EquipmentCategory`: `id`, `code`, `name`. `Equipment`: `id`, `code`, `name`, `name_en`, `description`, `category`, `image_media_id`, `synonyms`.
- `MediaFile`: `id`, `mime_type`, `size_bytes`, `width_px`, `height_px`, `duration_ms`, `url`, `url_expires_at`, `created_at`.
- `ExerciseSearchParams`: `limit`, tuỳ chọn `q`, `muscle_group_id` (`number[]`), `is_primary_only`, `available_equipment_id` (`number[]`), `max_difficulty_rank`, `cursor`.
- `AlternativesParams`: `limit`, tuỳ chọn `unavailable_equipment_id` (`number[]`), `cursor`. `EquipmentParams`: tuỳ chọn `category_id`, `limit`, `cursor`.
- `ExerciseFilters` (trạng thái bộ lọc của màn): `{ q: string; muscleGroupIds: number[]; isPrimaryOnly: boolean; equipmentIds: number[]; maxDifficultyRank: number | null }`.

Hook (`src/hooks/exercise-wiki/`), query key cố định:
- `useExerciseSearch(params)`: `['exercises', 'search', params]`.
- `useExerciseDetail(slug)`: `['exercises', 'detail', slug]`.
- `useAlternatives(slug, busyIds)`: `['exercises', 'alternatives', slug, busyIds]`.
- `useMuscleGroups()`: `['muscle-groups']`, `enabled` khi có `muscle_group:read`.
- `useEquipmentList()`: `['equipment']`, gọi `listEquipment({ limit: 100 })`, `enabled` khi có `equipment:read`.
- `useMediaUrl(mediaId: string | null)`:
  - `queryKey ['media', mediaId]`, `enabled: mediaId !== null`, `retry: false`, `staleTime: MEDIA_STALE_MS = 600_000` (10 phút, ngắn hơn TTL 900 giây của presigned URL, spec `be-media-delivery` §6 ý 5);
  - trả `string | null` = `resolveMediaUrl(data.url)`. Đang tải, lỗi hoặc `mediaId = null` thì trả `null`.
- `useDebouncedValue<T>(value, delayMs)`.

Hàm thuần (`src/screens/exercise-wiki/wiki-utils.ts`, export `SEARCH_DEBOUNCE_MS = 300`, `PAGE_LIMIT = 20`, `ALTERNATIVES_LIMIT = 10`, `LEVEL_OPTIONS`):
- `LEVEL_OPTIONS` = `[{ code: 'beginner', label: 'Cơ bản', rank: 1 }, { code: 'intermediate', label: 'Trung cấp', rank: 2 }, { code: 'advanced', label: 'Nâng cao', rank: 3 }]`. Nhãn và hạng lấy theo `seeds/02_reference.sql`, xem mục 6 ý 5.
- `buildSearchParams(filters: ExerciseFilters): ExerciseSearchParams`. Luôn có `limit: 20`. Chỉ thêm key khi có giá trị:
  - `q` = `filters.q.trim()` cắt còn tối đa 100 ký tự (giới hạn `max_length=100` của backend). Chuỗi rỗng sau trim thì không có key `q`.
  - `muscle_group_id` = bản sao sắp tăng dần, khi mảng không rỗng.
  - `is_primary_only: true` chỉ khi `isPrimaryOnly` và có ít nhất một nhóm cơ.
  - `available_equipment_id` = bản sao sắp tăng dần, khi mảng không rỗng.
  - `max_difficulty_rank` khi khác null.
- `buildAlternativesParams(busyIds: number[], cursor?: string): AlternativesParams`. Luôn có `limit: 10`. `unavailable_equipment_id` (sắp tăng dần) chỉ khi `busyIds` không rỗng. `cursor` chỉ khi khác `undefined`.
- `resolveMediaUrl(url: string, apiBaseUrl: string = API_BASE_URL): string | null`:
  - `url` bắt đầu bằng `http://` hoặc `https://` (presigned S3) thì trả nguyên;
  - `url` bắt đầu bằng `/` (đường dẫn tương đối ở chế độ local) thì trả `apiBaseUrl` bỏ đuôi `/api/v1` (có hoặc không có `/` cuối), nối với `url`;
  - còn lại (kể cả chuỗi rỗng) trả `null`.
- `pickHeroMedia(media: ExerciseMedia[]): ExerciseMedia | null`. Bỏ qua `video` (mục 3). Thứ tự ưu tiên:
  1. `gif` có `is_primary`;
  2. `gif` đầu tiên;
  3. `thumbnail` có `is_primary`;
  4. `thumbnail` đầu tiên;
  5. `image` đầu tiên;
  6. không có thì `null`.

  "Đầu tiên" là theo thứ tự mảng server trả (đã sắp theo `display_order`).
- `groupMusclesByRole(muscles)`: trả `{ primary: string[]; secondary: string[]; stabilizer: string[] }` gồm tên, giữ thứ tự gốc.
- `equipmentLine(equipment)`: nối tên bằng ", ". Thiết bị `is_optional` thêm hậu tố " (tuỳ chọn)". Mảng rỗng thì trả "Không cần thiết bị".
- `overlapLabel(overlap: number)`: `"Trùng nhóm cơ " + formatNumber(overlap × 100, 0) + "%"`.
- `hasPermission(me: Me | undefined, permission: string): boolean`.

### 2.4. Nhãn và thông điệp (test khẳng định đúng các chuỗi này)

- Phần tử bấm được (`accessibilityLabel` hoặc tên truy cập = chữ trên nút):
  - "Thử lại", "Quay lại", "Tập với AI", "Xoá bộ lọc", "Chỉ nhóm cơ chính";
  - "Tải lại nhóm cơ", "Tải lại thiết bị", "Tải lại bài thay thế", "Xem thêm bài thay thế";
  - vòng nhóm cơ: `name`; ô thiết bị: `name`; `LevelChip`: "Cơ bản", "Trung cấp", "Nâng cao"; chip thiết bị đang bận: `name`.
- Ô tìm kiếm: `accessibilityLabel="Ô tìm kiếm"` (có sẵn trong `SearchBar`).
- Tiêu đề mục ở tab: "Nhóm cơ", "Thiết bị", "Cấp độ tối đa". Ở chi tiết: "Nhóm cơ", "Thiết bị", "Các bước thực hiện", "Lỗi thường gặp", "Bài tập thay thế".

| Ngữ cảnh | Điều kiện (rẽ nhánh theo `getErrorCode`, không so `message`) | Thông điệp |
|---|---|---|
| Tab Khám phá | `me.permissions` thiếu `exercise:read` | Bạn không có quyền xem thư viện bài tập |
| Mọi màn | `permission_denied` (403) | Bạn không có quyền thực hiện thao tác này |
| Mọi màn | `network_error` | Không kết nối được máy chủ |
| Mọi màn | mã khác | `getErrorMessage(err)` |
| Danh sách rỗng | `data = []` | Không tìm thấy bài tập phù hợp · Thử từ khoá khác hoặc bỏ bớt bộ lọc |
| Bộ lọc nhóm cơ lỗi | bất kỳ lỗi | Không tải được nhóm cơ (nút "Tải lại nhóm cơ") |
| Bộ lọc thiết bị lỗi | bất kỳ lỗi | Không tải được thiết bị (nút "Tải lại thiết bị") |
| Chi tiết | `exercise_not_found` (404) | Không tìm thấy bài tập · Bài tập không tồn tại hoặc đã bị gỡ |
| Bài thay thế rỗng | `data = []` | Chưa có bài thay thế phù hợp |
| Bài thay thế lỗi | bất kỳ lỗi | `getErrorMessage(err)` (nút "Tải lại bài thay thế") |
| Thiết bị của bài | `equipment = []` | Không cần thiết bị |
| Media | `getMedia` lỗi bất kỳ hoặc không có media | Không hiện chữ; `MediaThumb` hiện khối có nhãn "Chưa có ảnh" |

### 2.5. File được thêm/sửa

- Thêm:
  - `src/screens/exercise-wiki/*`: màn hình, component riêng (vd `MuscleCircle.tsx`, `ExerciseFilters.tsx`, `AlternativesSection.tsx`), `wiki-utils.ts`;
  - `src/services/exercise-wiki.ts`, `src/types/exercise-wiki.ts`, `src/hooks/exercise-wiki/*`;
  - route `src/app/exercises/_layout.tsx`, `src/app/exercises/[slug].tsx`;
  - test trong `__tests__/` (gợi ý `fe-exercise-wiki-*.test.ts(x)`).
- Sửa:
  - `src/screens/exercise-wiki/ExploreScreen.tsx`.
  - `src/components/common/Chip.tsx`, **chỉ** `LevelChip`: thêm prop tuỳ chọn `selected?: boolean` (mặc định `false`). Khi có `onPress` thì thêm `accessibilityRole="button"`, `accessibilityLabel` = nhãn hiển thị và `accessibilityState={{ selected }}`. Khi `selected` thì có viền 2 px màu `levelColors[level].fg`. Không đổi `Chip`, không đổi hành vi khi không truyền prop mới. `__tests__/components.test.tsx` phải tiếp tục pass.

## 3. Ngoài phạm vi

- **"Thêm vào buổi tập" (bước 5)**: cần `GET/POST /workout-sessions...`, không nằm trong route của module (`modules.json`) và thuộc `fe-workout` (Q3).
- Màn camera AI, route `/ai-trainer/...`: thuộc `fe-ai-trainer`. Module này chỉ điều hướng tới đó (Q2).
- Điều kiện hiện nút AI theo `hasAiRules`/`pose-rules.json` (`fe-pose-logic` chưa merge) (Q2). Nhãn "AI" trên `ListItem` trong danh sách, vì `ExerciseSummaryResponse` không có `supports_ai_tracking` (Q4).
- `MuscleHeatmap` trên màn chi tiết (do `fe-workout` dựng) (Q6). Lọc theo nhóm cơ con (Q7).
- Phát video hướng dẫn (`media_role = 'video'`): cần `expo-video`, là thư viện mới (Q9). Luân phiên 2 ảnh JPG khi không có GIF.
- Ô "Quét thiết bị" ở đầu tab: thuộc `fe-equipment-scanner`.
- Giáo án mẫu (`/plan-templates`): thuộc `fe-workout`.
- Gắn header Bearer cho ảnh ở chế độ storage local (Q1). Module KHÔNG tự đọc token hay gắn header (`frontend-standards.md` §3).
- Ô "thời lượng" của ảnh mẫu 06: backend không có tham số này.
- Sửa file core, thêm thư viện (`package.json`, lockfile). Sửa component chung ngoài phần `LevelChip` ghi ở mục 2.5.
- Kiểm tra giao diện bằng ảnh: agent không nhìn thấy giao diện. Owner mở app trên điện thoại sau khi merge (`frontend-standards.md` §7).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/frontend-standards.md`: toàn bộ; đặc biệt §2, §3 (`res.data`, `getErrorCode`, ID danh mục là `number`), §4, §5, §6, §8.1–§8.3, §9.
- `docs/ui-refs/home-workout/README.md`. Mở ảnh `06-explore-search.jpg`, `02-home-body-focus.jpg`, `05-home-body-focus-arms.jpg`, `08-plan-detail.jpg`, `04-home-stretch-goals.jpg`.
- `AGENT_RESOURCES.md` §0, §1.1 (GIF 180 px, không phóng quá ~2 lần), §3.3. KHÔNG bịa số liệu tập luyện.
- "Mô tả dự án", mục 1 Exercise Wiki.
- `docs/architecture/Claude_api_respone.md` §1, §3, §5 (cursor), §10, §10.3 (`exercise_not_found`). `docs/architecture/04-auth-strategy.md` §7 (ý 7: ẩn/hiện theo `permissions`).
- Spec `docs/features/exercise-wiki.md` (§2, §6 ý 3, 4, 7, 8, 9; Q3, Q4, Q6) và `docs/features/be-media-delivery.md` (§6 ý 2, 3, 5; Q1). Spec `docs/features/fe-dashboard.md` §5 (quy ước test, mẫu mock).
- Schema và endpoint backend thật: `backend/app/schemas/catalog.py`, `backend/app/schemas/media.py`, `backend/app/api/v1/endpoints/catalog.py`, `backend/app/api/v1/endpoints/media.py`.
- Seed: `database/postgresql/seeds/02_reference.sql` (độ khó, nhóm cơ, thiết bị), `03_exercises.sql` (`dumbbell-row`, `barbell-row`, `lat-pulldown`, `seated-cable-row`), `01_rbac.sql` (role `user` có `exercise:read`, `equipment:read`, `muscle_group:read`); `docs/database/test-dataset.md` §1, §2, §4 (file media của seed chưa có trên S3).
- Code: `src/components/common/*` (đặc biệt `Chip.tsx`, `FilterTile.tsx`, `ListItem.tsx`, `MediaThumb.tsx`, `DetailSheet.tsx`, `SearchBar.tsx`, `StateViews.tsx`), `src/hooks/auth/useMe.ts`, `src/services/profile.ts` (mẫu service), `src/screens/profile/screen-error.ts`, `src/app/account/_layout.tsx`, `__tests__/fe-auth-goals.test.tsx` (mẫu mock service, `expo-router`, QueryClient).

**Giao diện** (agent mở ảnh để đối chiếu; không viết TC kiểu "giống ảnh"):
- Tab Khám phá (ảnh 06):
  - `ScreenHeader` "Khám phá", nền `background`, lề màn 16, giữa các mục 32;
  - vòng tròn nhóm cơ đường kính ~72, nền `surfaceMuted`, icon Ionicons (gợi ý `body-outline`) màu `primary`, tên bên dưới variant `meta`. Đang chọn: viền 2 px `primary`, nền `primarySoft`;
  - `FilterTile` thiết bị icon `barbell-outline`;
  - `LevelChip` 3 màu theo `levelColors`;
  - tiêu đề mục variant `title`.
- Danh sách (ảnh 02): `ListItem` ảnh vuông bo `thumb`, tên `itemTitle`, dòng phụ `meta`, tia sét độ khó, mũi tên tròn đen.
- Chip đang chọn (ảnh 02, 05): nền `primarySoft` + viền `primary`.
- Chi tiết (ảnh 08):
  - GIF lớn phía trên, tấm `surface` bo góc trên 24 phủ lên, nút back tròn mờ;
  - tên bài `display`/`title`;
  - "Tập với AI" là `GradientButton` cao 56;
  - các bước có số thứ tự; lỗi thường gặp có icon cảnh báo màu `flame`;
  - bài thay thế dạng `ListItem` trong thẻ trắng (ảnh 04).
- Màu và kích thước chỉ lấy từ `theme.ts`; có chế độ tối qua `useTheme()`. Phần tử bấm được cao ≥ 44 pt. Không dùng logo, ảnh người mẫu hay quảng cáo của app mẫu.

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test jest có ID ở đầu tên (`it('FEWIKI-01 …')`) và mọi test đó pass.

**Quy ước chung:**
- Không gọi backend thật.
  - Test màn hình dùng `jest.mock('@/services/exercise-wiki')` và `jest.mock('@/services/auth')` (`getMe`).
  - Riêng FEWIKI-03 kiểm tầng service bằng `jest.spyOn(api, 'get')` (`api` từ `@/services/api/client`).
- `jest.mock('expo-router', ...)` cung cấp `router.push`, `router.replace`, `router.back` (`jest.fn`), `useLocalSearchParams` (mặc định `{}`; màn chi tiết đặt `{ slug: 'dumbbell-row' }`), `Redirect`.
- `jest.mock('expo-image', ...)` **trong file test**: `Image` render một `View` có `testID={'image:' + source.uri}`, để test đọc được URL ảnh. `jest.setup.ts` là file core, không sửa.
- Mỗi test bọc trong `QueryClientProvider` với `new QueryClient({ defaultOptions: { queries: { retry: false } } })`, và đặt `useSession.setState({ status: 'signedIn', user: … })`. `jest.setTimeout(20_000)` như `fe-auth-goals.test.tsx`.
- Lỗi API giả là `AxiosError` có `response = { status, data: { error: { code, message, details, request_id } } }`. Lỗi mạng là `AxiosError` không có `response`.
- Bấm qua `getByLabelText(<nhãn>)`, `getByRole('button', { name })` hoặc `getByText(<tên bài>)`. Debounce dùng timer thật, kiểm bằng `waitFor`.
- **Dữ liệu giả** (theo seed `02_reference.sql`, `03_exercises.sql`). ID danh mục ở DB là IDENTITY nên số dưới đây là giá trị giả cố định:
  - **me demo**: `id "5eed0000-0000-4000-8000-000000000003"`, `display_name "An"`, `unit_system "metric"`, `roles ["user"]`, `permissions ["exercise:read","equipment:read","muscle_group:read","plan_template:read","workout:manage_own","body_metric:manage_own"]`.
  - **nhóm cơ** (`has_more false`): 6 nút gốc theo thứ tự `{1,"chest","Ngực"}`, `{2,"back","Lưng", children:[{16,"lats","Lưng xô",parent_id 2}]}`, `{3,"shoulders","Vai"}`, `{4,"arms","Tay"}`, `{5,"core","Bụng"}`, `{6,"legs","Chân"}`. Các nút gốc khác có `children []`.
  - **thiết bị** (`has_more false`): `{1,"barbell","Tạ đòn"}`, `{3,"dumbbell","Tạ đơn", synonyms ["tạ tay"]}`, `{10,"flat_bench","Ghế phẳng"}`, `{21,"lat_pulldown_machine","Máy kéo xô"}`.
  - **media**: `T = "9ea73eb9-82e2-421b-866f-91f82ebffcbb"` (thumbnail của dumbbell-row) và `G = "4ff3c43a-baa6-4929-ab9d-2d3b4bfebe5d"` (GIF của dumbbell-row).
    - `getMedia(T)` trả `{ id T, mime_type "image/jpeg", width_px 400, height_px 300, duration_ms null, url "/api/v1/media/" + T + "/content", url_expires_at null, … }`.
    - `getMedia(G)` trả `{ id G, mime_type "image/gif", width_px 480, height_px 360, duration_ms 4310, url "https://s3.test/catalog/exercises/dumbbell-row/demo.gif?X-Amz-Signature=fake", url_expires_at "2026-11-29T09:15:00Z", … }`.
    - Gọi tắt `LOCAL_T` = `API_BASE_URL.replace(/\/api\/v1\/?$/, '') + "/api/v1/media/" + T + "/content"`.
  - **trang kết quả 1** (`next_cursor null`, `has_more false`):
    - `{ id 10, slug "dumbbell-row", name "Chèo tạ đơn một tay", name_en "One-Arm Dumbbell Row", category "strength", difficulty_code "beginner", difficulty_name "Cơ bản", difficulty_rank 1, thumbnail_media_id T }`;
    - `{ id 12, slug "lat-pulldown", name "Kéo xô máy", difficulty_code "beginner", difficulty_name "Cơ bản", difficulty_rank 1, thumbnail_media_id null, … }`;
    - `{ id 23, slug "barbell-row", name "Chèo tạ đòn", difficulty_code "intermediate", difficulty_name "Trung cấp", difficulty_rank 2, thumbnail_media_id null, … }`.
  - **chi tiết dumbbell-row** (theo seed):
    - `id 10`, `description "Kéo tạ đơn về hông, tay và gối tựa ghế."`, `category "strength"`, `mechanic "compound"`, `force_type "pull"`, `is_unilateral true`, `met_value 4.5`, `supports_ai_tracking true`;
    - `difficulty {1,"beginner","Cơ bản",1}`;
    - `muscles`: `lats` "Lưng xô" primary 1.0; `upper_back` "Lưng giữa" secondary 0.6; `rear_delts` "Vai sau" secondary 0.4; `biceps` "Tay trước" secondary 0.4;
    - `equipment`: `{3,"dumbbell","Tạ đơn",is_optional false}`, `{10,"flat_bench","Ghế phẳng",is_optional false}`;
    - `instructions`:
      1. "Tì gối và tay cùng bên lên ghế, lưng song song sàn, tay kia cầm tạ."
      2. "Kéo tạ về phía hông, khuỷu tay sát thân, siết bả vai."
      3. "Hạ tạ chậm đến khi tay duỗi, giữ lưng không xoay."
    - `mistakes`:
      - `DB_ROW_TORSO_ROTATION` "Xoay thân khi kéo" / "Xoay vai/hông để kéo tạ nặng." / cue "Giữ vai song song sàn, giảm tạ.";
      - `DB_ROW_ROUNDED_BACK` "Cong lưng" / "Lưng cong khi cúi người." / cue "Ưỡn ngực, giữ lưng thẳng.";
    - `media`: `[{ media_id T, media_role "thumbnail", is_primary true, display_order 0, mime_type "image/jpeg" }, { media_id G, media_role "gif", is_primary true, display_order 1, mime_type "image/gif", duration_ms 4310 }]`.
  - **chi tiết lat-pulldown**:
    - `name "Kéo xô máy"`, `supports_ai_tracking false`, `difficulty {1,"beginner","Cơ bản",1}`;
    - `muscles` `lats` "Lưng xô" primary, `biceps` "Tay trước" secondary;
    - `equipment [{21,"lat_pulldown_machine","Máy kéo xô",false}]`;
    - `mistakes [{ code "PULLDOWN_LEAN_BACK", title "Ngả người quá nhiều", … }]`, `media []`.
  - **bài thay thế dumbbell-row** (`has_more false`; `score` là giá trị giả):
    - `{23,"barbell-row","Chèo tạ đòn",rank 2,is_curated true,muscle_overlap 1.0,score 1.55}`;
    - `{25,"seated-cable-row","Kéo cáp ngồi",rank 1,is_curated true,muscle_overlap 1.0,score 1.5}`;
    - `{12,"lat-pulldown","Kéo xô máy",rank 1,is_curated false,muscle_overlap 0.5,score 0.6}`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FEWIKI-01 | `buildSearchParams`, `buildAlternativesParams` (`wiki-utils.ts`) | (a) bộ lọc rỗng `{ q: "", muscleGroupIds: [], isPrimaryOnly: false, equipmentIds: [], maxDifficultyRank: null }`. (b) `q "  Lưng xô  "`. (c) `q` gồm 120 chữ "a". (d) `muscleGroupIds [16, 2]`, `isPrimaryOnly true`, `equipmentIds [10, 3]`, `maxDifficultyRank 2`. (e) `isPrimaryOnly true`, `muscleGroupIds []`. (f) `q "   "`. `buildAlternativesParams([])`, `([10, 3])`, `([], "c-2")` | (a) `toEqual({ limit: 20 })`. (b) `{ limit: 20, q: "Lưng xô" }`. (c) `q` dài đúng 100. (d) `{ limit: 20, muscle_group_id: [2, 16], is_primary_only: true, available_equipment_id: [3, 10], max_difficulty_rank: 2 }`; mảng đầu vào không bị đổi thứ tự. (e), (f) `{ limit: 20 }` (không có key `is_primary_only`, `q`). Lần lượt: `{ limit: 10 }`; `{ limit: 10, unavailable_equipment_id: [3, 10] }`; `{ limit: 10, cursor: "c-2" }` |
| FEWIKI-02 | `resolveMediaUrl`, `pickHeroMedia`, `groupMusclesByRole`, `equipmentLine`, `overlapLabel`, `LEVEL_OPTIONS` | `resolveMediaUrl` với: `("https://s3.test/a.gif?X=1", "http://10.0.0.2:8000/api/v1")`; `("/api/v1/media/abc/content", "http://10.0.0.2:8000/api/v1")`; `("/api/v1/media/abc/content", "http://10.0.0.2:8000/api/v1/")`; `("", …)`; `("media/abc", …)`. `pickHeroMedia` với: `media` của dumbbell-row; `[thumbnail T (is_primary false), video V, image I]`; `[gif G2 is_primary false, gif G1 is_primary true]`; `[video V, image I]`; `[video V]`; `[]`. `groupMusclesByRole(muscles dumbbell-row)`. `equipmentLine` với `equipment` của dumbbell-row; với `[{… "Tạ đòn", false}, {… "Khung squat", true}]`; với `[]`. `overlapLabel(1)`, `(0.667)`, `(0)` | `"https://s3.test/a.gif?X=1"`; `"http://10.0.0.2:8000/api/v1/media/abc/content"` (cả hai dạng base); `null`; `null`. `pickHeroMedia`: phần tử G; T; G1; I; `null`; `null`. `{ primary: ["Lưng xô"], secondary: ["Lưng giữa","Vai sau","Tay trước"], stabilizer: [] }`. `"Tạ đơn, Ghế phẳng"`; `"Tạ đòn, Khung squat (tuỳ chọn)"`; `"Không cần thiết bị"`. `"Trùng nhóm cơ 100%"`, `"Trùng nhóm cơ 67%"`, `"Trùng nhóm cơ 0%"`. `LEVEL_OPTIONS.map(o => [o.code, o.label, o.rank])` == `[["beginner","Cơ bản",1],["intermediate","Trung cấp",2],["advanced","Nâng cao",3]]` |
| FEWIKI-03 | `src/services/exercise-wiki.ts` | `jest.spyOn(api, "get")` trả `{ data: X }`. Gọi lần lượt: `searchExercises({ limit: 20, q: "lưng", muscle_group_id: [2, 16] })`, `getExercise("dumbbell-row")`, `listAlternatives("dumbbell-row", { limit: 10, unavailable_equipment_id: [1] })`, `listMuscleGroups()`, `listEquipment({ limit: 100 })`, `getMedia(G)`. Sau đó (không spy) gọi `api.getUri({ url: "/exercises", params: { muscle_group_id: [2, 16], limit: 20 }, paramsSerializer: { indexes: null } })` | Gọi đúng lần lượt: `api.get("/exercises", { params: { limit: 20, q: "lưng", muscle_group_id: [2, 16] }, paramsSerializer: { indexes: null } })`; `api.get("/exercises/dumbbell-row")`; `api.get("/exercises/dumbbell-row/alternatives", { params: { limit: 10, unavailable_equipment_id: [1] }, paramsSerializer: { indexes: null } })`; `api.get("/muscle-groups")`; `api.get("/equipment", { params: { limit: 100 } })`; `api.get("/media/" + G)`. Mỗi hàm trả đúng `X` (không `.data.data`). `getUri` kết thúc bằng `/exercises?muscle_group_id=2&muscle_group_id=16&limit=20` (không có `[]`) |
| FEWIKI-04 | Tab Khám phá: quyền và trạng thái `me` (`ExploreScreen`) | (a) `getMe` không bao giờ resolve. (b) `getMe` lần 1 reject lỗi mạng, lần 2 trả me demo; bấm "Thử lại". (c) `getMe` trả me demo nhưng `permissions` không có `exercise:read`. (d) `getMe` trả me demo nhưng `permissions` chỉ có `["exercise:read"]` | (a) có `getByLabelText("Đang tải...")`; `searchExercises` chưa được gọi. (b) hiện "Không kết nối được máy chủ"; sau khi bấm thì `getMe` được gọi 2 lần và `searchExercises` được gọi. (c) hiện "Bạn không có quyền xem thư viện bài tập"; `searchExercises`, `listMuscleGroups`, `listEquipment`, `getMedia` đều không được gọi. (d) hiện "Chèo tạ đơn một tay"; `queryByText("Nhóm cơ")` và `queryByText("Thiết bị")` là `null`; `listMuscleGroups` và `listEquipment` không được gọi |
| FEWIKI-05 | Tab Khám phá: tải ban đầu và hiển thị | me demo; `searchExercises` trả trang kết quả 1; `listMuscleGroups` trả nhóm cơ; `listEquipment` trả thiết bị; `getMedia` trả theo id như dữ liệu giả | `searchExercises` được gọi đúng 1 lần với `{ limit: 20 }`; `listMuscleGroups` được gọi; `listEquipment` được gọi với `{ limit: 100 }`. Có 6 button nhóm cơ "Ngực", "Lưng", "Vai", "Tay", "Bụng", "Chân"; `queryByText("Lưng xô")` là `null`. Có button "Tạ đòn", "Tạ đơn", "Ghế phẳng", "Máy kéo xô"; button "Cơ bản", "Trung cấp", "Nâng cao". Hiện "Chèo tạ đơn một tay", "Kéo xô máy", "Chèo tạ đòn" theo đúng thứ tự đó, "Trung cấp" (meta). Có 2 phần tử `getAllByLabelText("Độ khó 1/3")` và 1 `getByLabelText("Độ khó 2/3")`. `getMedia` chỉ được gọi với `T` (không gọi với `null`); có `getByTestId("image:" + LOCAL_T)`; có `getAllByLabelText("Chưa có ảnh")` dài 2. Không có "Xoá bộ lọc" |
| FEWIKI-06 | Tab Khám phá: tìm kiếm có debounce | Dữ liệu như FEWIKI-05. (a) `changeText` ô "Ô tìm kiếm" thành `"L"` rồi ngay sau đó thành `"Lưng xô"`. (b) Bấm "Huỷ". (c) `changeText` thành `"   "` | (a) Trong `waitFor`: `searchExercises` có lần gọi với `{ limit: 20, q: "Lưng xô" }`; không lần gọi nào có `q: "L"`; hiện "Xoá bộ lọc". (b) ô trống; lần gọi cuối là `{ limit: 20 }` (hoặc dùng lại cache, nhưng màn hiện lại kết quả trang 1); "Xoá bộ lọc" biến mất. (c) không có lần gọi nào có key `q` sau bước (b) |
| FEWIKI-07 | Tab Khám phá: lọc đa điều kiện | Dữ liệu như FEWIKI-05; bấm lần lượt: (1) "Lưng"; (2) "Chỉ nhóm cơ chính"; (3) "Tạ đơn"; (4) "Ghế phẳng"; (5) "Trung cấp"; (6) "Trung cấp" lần nữa; (7) "Xoá bộ lọc" | Ban đầu không có button "Chỉ nhóm cơ chính". Sau mỗi bước, `searchExercises` có lần gọi mới với đúng: (1) `{ limit: 20, muscle_group_id: [2] }`, button "Lưng" có `accessibilityState.selected = true`, xuất hiện "Chỉ nhóm cơ chính"; (2) thêm `is_primary_only: true`; (3) thêm `available_equipment_id: [3]`; (4) `available_equipment_id: [3, 10]`; (5) thêm `max_difficulty_rank: 2`, `LevelChip` "Trung cấp" có `accessibilityState.selected = true`; (6) không còn key `max_difficulty_rank`, "Trung cấp" có `selected = false`; (7) lần gọi cuối `{ limit: 20 }` (hoặc dùng lại cache trang 1); "Lưng", "Tạ đơn", "Ghế phẳng" đều `selected = false`; "Chỉ nhóm cơ chính" và "Xoá bộ lọc" biến mất |
| FEWIKI-08 | Tab Khám phá: 4 trạng thái của danh sách | me demo, bộ lọc trả bình thường. `searchExercises`: (a) không bao giờ resolve; (b) lần 1 reject lỗi mạng, lần 2 trả trang kết quả 1; bấm "Thử lại"; (c) reject 403 `permission_denied`; (d) trả `{ data: [], pagination: { next_cursor: null, has_more: false } }` | (a) có `getByLabelText("Đang tải...")`; button "Lưng" vẫn hiện. (b) hiện "Không kết nối được máy chủ" và "Thử lại"; sau khi bấm thì hiện "Chèo tạ đơn một tay"; `searchExercises` được gọi 2 lần. (c) hiện "Bạn không có quyền thực hiện thao tác này". (d) hiện "Không tìm thấy bài tập phù hợp" và "Thử từ khoá khác hoặc bỏ bớt bộ lọc" |
| FEWIKI-09 | Tab Khám phá: phân trang cursor | me demo. `searchExercises` trang 1 = trang kết quả 1 nhưng `pagination { next_cursor: "c-2", has_more: true }`; trang 2 = `[{ id 30, slug "pull-up", name "Hít xà đơn", difficulty_name "Trung cấp", difficulty_rank 2, thumbnail_media_id null, … }]`, `has_more false`. Bấm "Lưng" trước, rồi gọi `fireEvent(getByTestId("exercise-list"), "onEndReached")` 2 lần (chờ trang 2 về giữa hai lần) | Lần gọi có cursor là `{ limit: 20, muscle_group_id: [2], cursor: "c-2" }` (giữ bộ lọc); lần gọi trước đó không có key `cursor`. Sau đó hiện "Hít xà đơn" sau "Chèo tạ đòn". Tổng số lần gọi `searchExercises` có `muscle_group_id: [2]` là đúng 2 (lần `onEndReached` thứ hai không gọi thêm) |
| FEWIKI-10 | Tab Khám phá: lỗi của bộ lọc | me demo, `searchExercises` trả trang kết quả 1. (a) `listMuscleGroups` lần 1 reject lỗi mạng, lần 2 trả nhóm cơ; bấm "Tải lại nhóm cơ". (b) `listEquipment` lần 1 reject 403 `permission_denied`, lần 2 trả thiết bị; bấm "Tải lại thiết bị" | (a) hiện "Không tải được nhóm cơ"; "Chèo tạ đơn một tay" vẫn hiện; sau khi bấm thì có button "Lưng"; `listMuscleGroups` được gọi 2 lần. (b) hiện "Không tải được thiết bị"; "Chèo tạ đơn một tay" vẫn hiện; sau khi bấm thì có button "Tạ đơn" |
| FEWIKI-11 | Tab Khám phá: điều hướng | Dữ liệu như FEWIKI-05; bấm "Chèo tạ đơn một tay", rồi bấm "Chèo tạ đòn" | `router.push` lần lượt được gọi với `"/exercises/dumbbell-row"` và `"/exercises/barbell-row"` |
| FEWIKI-12 | Chi tiết bài tập: nội dung kỹ thuật (`ExerciseDetailScreen`) | `useLocalSearchParams` trả `{ slug: "dumbbell-row" }`; `getExercise` trả chi tiết dumbbell-row; `listAlternatives` trả bài thay thế; `getMedia` theo id | `getExercise` được gọi với `"dumbbell-row"`. Hiện "Chèo tạ đơn một tay", "One-Arm Dumbbell Row", "Cơ bản", `getByLabelText("Độ khó 1/3")`, "Kéo tạ đơn về hông, tay và gối tựa ghế.". Hiện các mục "Nhóm cơ", "Thiết bị", "Các bước thực hiện", "Lỗi thường gặp", "Bài tập thay thế". Có "Cơ chính: Lưng xô" và "Cơ phụ: Lưng giữa, Vai sau, Tay trước"; `queryByText(/Cơ ổn định/)` là `null`. Có "Tạ đơn, Ghế phẳng". Có "1. Tì gối và tay cùng bên lên ghế, lưng song song sàn, tay kia cầm tạ.", "2. Kéo tạ về phía hông, khuỷu tay sát thân, siết bả vai.", "3. Hạ tạ chậm đến khi tay duỗi, giữ lưng không xoay.". Có "Xoay thân khi kéo", "Xoay vai/hông để kéo tạ nặng.", "Cách sửa: Giữ vai song song sàn, giảm tạ.", "Cong lưng", "Cách sửa: Ưỡn ngực, giữ lưng thẳng." |
| FEWIKI-13 | Chi tiết bài tập: media chính | (a) như FEWIKI-12. (b) chi tiết dumbbell-row nhưng `media` chỉ có thumbnail T. (c) chi tiết lat-pulldown (`media []`), slug `lat-pulldown`. (d) như (a) nhưng `getMedia(G)` reject 404 `not_found` | (a) `getMedia` được gọi với `G` và **không** được gọi với `T`; có `getByTestId("image:https://s3.test/catalog/exercises/dumbbell-row/demo.gif?X-Amz-Signature=fake")`. (b) có `getByTestId("image:" + LOCAL_T)`. (c) `getMedia` không được gọi; có `getByLabelText("Chưa có ảnh")`; "Kéo xô máy" vẫn hiện. (d) có `getByLabelText("Chưa có ảnh")`; "Chèo tạ đơn một tay" và "Cơ chính: Lưng xô" vẫn hiện; `queryByText("Không kết nối được máy chủ")` là `null`; `queryByText(/Thử lại/)` là `null` |
| FEWIKI-14 | Chi tiết bài tập: nút "Tập với AI" | (a) chi tiết dumbbell-row (`supports_ai_tracking true`); bấm "Tập với AI". (b) slug `lat-pulldown`, chi tiết lat-pulldown (`supports_ai_tracking false`) | (a) có button "Tập với AI"; bấm thì `router.push("/ai-trainer/dumbbell-row")` được gọi 1 lần. (b) `queryByLabelText("Tập với AI")` là `null`; "Kéo xô máy" và "Máy kéo xô" vẫn hiện |
| FEWIKI-15 | Chi tiết bài tập: bài thay thế và thiết bị đang bận | Như FEWIKI-12. Lần gọi `listAlternatives` có `unavailable_equipment_id: [3]` trả `[seated-cable-row, lat-pulldown]` (`has_more false`). Bấm chip "Tạ đơn" (trong mục bài thay thế), rồi bấm "Kéo cáp ngồi" | Lần gọi đầu: `listAlternatives("dumbbell-row", { limit: 10 })`. Hiện "Chèo tạ đòn", "Kéo cáp ngồi", "Kéo xô máy" theo thứ tự đó; có 2 phần tử "Gợi ý"; có 2 phần tử "Trùng nhóm cơ 100%" và 1 "Trùng nhóm cơ 50%". Hiện "Thiết bị đang bận:" cùng 2 chip `getByRole("button", { name: "Tạ đơn" })` và `getByRole("button", { name: "Ghế phẳng" })`, đều `selected = false`. Sau khi bấm "Tạ đơn": chip có `selected = true`; `listAlternatives` được gọi với `("dumbbell-row", { limit: 10, unavailable_equipment_id: [3] })`; `queryByText("Chèo tạ đòn")` là `null`. Bấm "Kéo cáp ngồi" thì `router.push("/exercises/seated-cable-row")` được gọi |
| FEWIKI-16 | Chi tiết bài tập: trạng thái của mục bài thay thế | Chi tiết dumbbell-row. `listAlternatives`: (a) trả `{ data: [], pagination: { next_cursor: null, has_more: false } }`; (b) lần 1 reject lỗi mạng, lần 2 trả bài thay thế; bấm "Tải lại bài thay thế"; (c) trang 1 = `[barbell-row]`, `pagination { next_cursor: "a-2", has_more: true }`; trang 2 = `[seated-cable-row]`, `has_more false`; bấm "Xem thêm bài thay thế" | (a) hiện "Chưa có bài thay thế phù hợp". (b) hiện "Không kết nối được máy chủ"; "Cơ chính: Lưng xô" vẫn hiện; sau khi bấm thì hiện "Chèo tạ đòn". (c) ban đầu có button "Xem thêm bài thay thế"; sau khi bấm, `listAlternatives` được gọi với `("dumbbell-row", { limit: 10, cursor: "a-2" })`; hiện "Kéo cáp ngồi"; nút "Xem thêm bài thay thế" biến mất |
| FEWIKI-17 | Chi tiết bài tập: 4 trạng thái và nút quay lại | `getExercise`: (a) không bao giờ resolve; (b) reject 404 `exercise_not_found`; (c) lần 1 reject lỗi mạng, lần 2 trả chi tiết dumbbell-row; bấm "Thử lại"; (d) reject 403 `permission_denied`. (e) Dữ liệu như FEWIKI-12. Ở mỗi ca bấm "Quay lại" | (a) có `getByLabelText("Đang tải...")`. (b) hiện "Không tìm thấy bài tập" và "Bài tập không tồn tại hoặc đã bị gỡ"; `queryByLabelText("Thử lại")` là `null`. (c) hiện "Không kết nối được máy chủ"; sau khi bấm thì hiện "Chèo tạ đơn một tay"; `getExercise` được gọi 2 lần. (d) hiện "Bạn không có quyền thực hiện thao tác này". Ở mọi ca (a)–(e), "Quay lại" gọi `router.back()` |
| FEWIKI-18 | Component `LevelChip` (sửa trong `Chip.tsx`) | (a) `<LevelChip level="intermediate" label="Trung cấp" selected onPress={fn} />`; bấm. (b) `<LevelChip level="beginner" label="Cơ bản" onPress={fn} />`. (c) `<LevelChip level="advanced" />` | (a) `getByRole("button", { name: "Trung cấp" })` có `accessibilityState.selected = true`; bấm thì `fn` được gọi 1 lần. (b) button "Cơ bản" có `selected = false`. (c) hiện "Nâng cao" (nhãn mặc định của `levelColors`); `queryByRole("button")` là `null` (hành vi cũ khi không có `onPress`). `__tests__/components.test.tsx` vẫn pass |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Chỉ gọi endpoint ở §8.3** (`frontend-standards.md`, dòng "Khám phá") và route của module trong `modules.json` (`/exercises`, `/muscle-groups`, `/equipment`, `/media`), cộng `GET /auth/me` qua `useMe`. Mọi endpoint đều có trong `backend/app/api/v1/endpoints/catalog.py` và `media.py`. KHÔNG gọi `/workout-sessions` (Q3), `/plan-templates` hay `/ai/equipment-scans`.
2. **Mã lỗi** chỉ dùng mã đã đăng ký ở `Claude_api_respone.md` §10: `exercise_not_found` (§10.3), `permission_denied`, `validation_error`, `not_found`.
   - `network_error` là hằng nội bộ `NETWORK_ERROR` của `errors.ts`, không phải mã backend. Token (`token_*`, `account_disabled`) do `client.ts` (core) xử lý.
   - Rẽ nhánh theo `getErrorCode`, KHÔNG so `message`.
   - Lỗi của `GET /media` (hiện là `not_found`, có thể đổi thành `media_not_found` theo Q1 của `be-media-delivery`) **không** rẽ nhánh theo mã: mọi lỗi media đều chuyển sang hình dự phòng. Vì vậy đổi mã sau này không làm hỏng module.
3. **Quyền** (doc 04 §7 ý 7; `01_rbac.sql`; spec `exercise-wiki` §6 ý 1): `/exercises*` cần `exercise:read`, `/muscle-groups` cần `muscle_group:read`, `/equipment` cần `equipment:read`. Media bài tập cần `exercise:read` (spec `be-media-delivery` §6 ý 3). Thiếu quyền thì ẩn phần tương ứng và không gọi API. Mọi role seed đều có cả 3 quyền đọc.
4. **Tham số lặp** (`muscle_group_id`, `available_equipment_id`, `unavailable_equipment_id`) PHẢI gửi dạng `a=1&a=2` (doc 05 §2.5; `ExerciseSearchQuery` dùng `list[int]`). Mặc định Axios gửi `a[]=1`, FastAPI không đọc được dạng này. Vì vậy service dùng `paramsSerializer: { indexes: null }` (FEWIKI-03).
5. **Lọc cấp độ** dùng `max_difficulty_rank`, tham số duy nhất backend có cho độ khó. Kịch bản "mức độ từ dễ đến khó" được hiểu là "đến mức", và kết quả đã sắp theo độ khó tăng dần.
   - Tiêu đề mục ghi rõ "Cấp độ tối đa".
   - Nhãn "Cơ bản / Trung cấp / Nâng cao" và hạng 1/2/3 lấy theo `seeds/02_reference.sql`, khớp `difficulty_name` server trả. Nhãn mặc định của `levelColors` ("Người bắt đầu"…) chỉ dùng khi không truyền `label`.
   - Backend chưa có `/difficulty-levels` (Q4 của `exercise-wiki`), nên ánh xạ được đặt trong `LEVEL_OPTIONS` (Q5).
6. **"Nhóm cơ chính/phụ"** (bước 2) dùng `is_primary_only`: chip "Chỉ nhóm cơ chính" chỉ có tác dụng khi đã chọn nhóm cơ. Không chọn thì tìm cả nhóm cơ chính lẫn phụ.
   - Vòng tròn chỉ gồm 6 nút gốc. Chọn nhóm cha thì backend tự gồm cả nhóm con (EXW-04). Từ khoá "Lưng xô" vẫn tìm được qua `q` (Q7).
7. **Nút "Tập với AI"** hiện khi `supports_ai_tracking === true`, theo ghi chú `modules.json`. Điều kiện thứ hai ở §8.3 (`pose-rules.json`/`hasAiRules`) chưa có vì `fe-pose-logic` chưa merge (Q2).
   - Bấm thì `router.push('/ai-trainer/' + slug)`. Route này thuộc thư mục feature `ai-trainer` (`frontend-standards.md` §2) và do `fe-ai-trainer` tạo. Module này KHÔNG tạo file trong `src/app/ai-trainer/`.
8. **URL media.** `GET /media/{id}` trả `url` (`be-media-delivery` §6 ý 5).
   - S3: presigned URL tuyệt đối, dùng nguyên.
   - Local: đường dẫn tương đối `/api/v1/media/{id}/content`. `resolveMediaUrl` ghép với gốc của `API_BASE_URL`, không dựng URL từ host khác. Ở chế độ local, route này cần Bearer, nhưng module không được gắn header (`frontend-standards.md` §3), nên ảnh có thể không tải được khi dev (Q1).
   - `staleTime` 10 phút < TTL 900 giây, nên URL được lấy lại trước khi hết hạn.
   - Hiện media chính theo `pickHeroMedia`: ưu tiên GIF (bước 3 "trình chiếu video/GIF"), bỏ qua video vì cần `expo-video` (Q9).
9. **Bài thay thế** (bước 4).
   - Người dùng đánh dấu "thiết bị đang bận" ngay trên các thiết bị bắt buộc của bài. Danh sách gửi qua `unavailable_equipment_id`, và backend loại bài cần thiết bị đó (spec `exercise-wiki` EXW-10).
   - Chỉ liệt kê thiết bị bắt buộc, vì backend không tính thiết bị tuỳ chọn.
   - Mỗi trang lấy 10 bài (`ALTERNATIVES_LIMIT`), nút "Xem thêm bài thay thế" để lấy trang sau.
10. **Thứ tự hiển thị** giữ nguyên thứ tự server trả cho bài tập, nhóm cơ, thiết bị, các bước, lỗi, bài thay thế. Server đã sắp theo kịch bản (spec `exercise-wiki` §6 ý 3, 7, 9). Client KHÔNG sắp lại.
11. **Tìm kiếm.** Debounce 300 ms để không gọi API mỗi lần gõ. `q` được trim và cắt còn 100 ký tự cho khớp `max_length=100` của backend, nên client không bao giờ gây `422`. Query key chứa `params` đã chuẩn hoá (mảng sắp tăng dần), nên cùng bộ lọc dùng chung cache.
12. **Nhóm cơ trên chi tiết** hiện dạng chữ theo vai trò (Chính / Phụ / Ổn định). `MuscleHeatmap` chưa có (do `fe-workout` dựng) (Q6). Vòng tròn nhóm cơ dùng icon, vì `catalog.muscle_groups` không có media (Q10).
13. **Sửa component chung** chỉ ở `LevelChip` (thêm `selected` và thuộc tính truy cập). Lý do: `frontend-standards.md` §4 yêu cầu phần tử bấm được có `accessibilityLabel`, và chip lọc cần thể hiện trạng thái chọn như ảnh mẫu 05. Hành vi cũ giữ nguyên (FEWIKI-18).
14. **Dùng lại, không viết lại**: `useMe`, `formatNumber`, `screenErrorMessage`, `getErrorMessage`, `getErrorCode`, `Page<T>`, `API_BASE_URL` và các component chung ở mục 1.
15. Không thêm thư viện, không sửa file core. Nếu thấy bắt buộc phải sửa core (vd cần gắn header cho ảnh) thì dừng lại và báo, không tự sửa.

**Câu hỏi mở (gửi nhóm):**

- **Q1.** Ảnh ở chế độ `STORAGE_BACKEND=local`: `url` là `/api/v1/media/{id}/content` và cần header Bearer. Module không được đọc token hay gắn header (`frontend-standards.md` §3), nên khi dev ảnh không tải được. Đề xuất `fe-core` thêm vào `src/services/api/` một hàm `authImageSource(url)`, trả `{ uri, headers: { Authorization } }` cho `expo-image`. Hoặc chạy VM với `STORAGE_BACKEND=s3`. Lưu ý: file media của seed chưa có trên kho (`test-dataset.md` §4).
- **Q2.** Xác nhận route camera AI của `fe-ai-trainer` là `src/app/ai-trainer/[slug].tsx` (`/ai-trainer/{slug}`). Khi `fe-pose-logic` merge, điều kiện hiện nút có đổi thành `supports_ai_tracking && hasAiRules(slug)` theo §8.3 không?
- **Q3.** "Thêm vào buổi tập" (bước 5) cần `GET /workout-sessions?status=in_progress` và `POST /workout-sessions/{session_id}/exercises` (`added_via="wiki"`). Route này không nằm trong danh sách của module. Cho phép `fe-exercise-wiki` gọi ở vòng sau, hay giao cho `fe-workout`?
- **Q4.** Nhãn "AI" trên `ListItem` (§8.3) cần `supports_ai_tracking` trong `ExerciseSummaryResponse` (`GET /exercises`). Đề xuất module backend `exercise-wiki` thêm field này. Đây là thay đổi bổ sung, không phá tương thích.
- **Q5.** Lọc cấp độ hiện là "tối đa" (`max_difficulty_rank`). Nhóm có cần lọc đúng một cấp (cần thêm `min_difficulty_rank` hoặc `difficulty_code` ở backend) và endpoint `/difficulty-levels` (Q4 của `exercise-wiki`) để không đặt cứng `LEVEL_OPTIONS` không?
- **Q6.** Khi `fe-workout` dựng xong `MuscleHeatmap`, có thêm hình tô nhóm cơ (theo `heatmap_region_key`) vào màn chi tiết không? Cần bổ sung `heatmap_region_key` vào `ExerciseMuscleSchema`, vì hiện chỉ có `code`.
- **Q7.** Có cần hiện nhóm cơ con (vd "Lưng xô") thành chip phụ sau khi chọn một vòng nhóm cha không? Hiện chỉ có 6 nhóm gốc.
- **Q8.** Thứ tự ưu tiên media chính là GIF → thumbnail → ảnh. Có đúng ý nhóm không, hay muốn ưu tiên video khi có?
- **Q9.** Phát video hướng dẫn (`media_role = 'video'`, vd `barbell-back-squat`) cần `expo-video`, là thư viện mới. Nhóm có duyệt để chạy lại module với `allow_new_dependencies: yes` không?
- **Q10.** Vòng tròn nhóm cơ ở ảnh mẫu 06 có ảnh minh hoạ, nhưng DB không có media cho nhóm cơ. Có thêm cột hoặc ảnh tĩnh cho 6 nhóm gốc không? Nếu thêm ảnh tĩnh vào `src/assets/` thì nguồn ảnh lấy theo `AGENT_RESOURCES.md` §1. Hiện dùng icon.
