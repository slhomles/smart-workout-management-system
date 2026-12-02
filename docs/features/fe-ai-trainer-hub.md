---
module: fe-ai-trainer-hub
branch: feat/add-fe-ai-trainer-hub
commit_scope: fe-ai-trainer-hub
owner: phuc
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE Lối tắt & Màn hình chọn bài tập AI Chỉnh tư thế

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Bổ sung điểm truy cập rõ ràng cho tính năng **AI Chỉnh tư thế** ngay trên giao diện chính của ứng dụng (`Tập luyện` và `Khám phá`) cùng một màn hình chuyên biệt `/ai-trainer` liệt kê toàn bộ các bài tập đã có luật tư thế AI trong `shared/constants/pose-rules.json`, cho phép tìm kiếm, lọc theo kiểu đo (`Đếm rep` / `Giữ tĩnh`) và góc đặt camera (`Quay ngang` / `Chính diện`), rồi mở thẳng màn hình tập với AI `/ai-trainer/<slug>` chỉ với một chạm. Thuộc chức năng 5 (Chỉnh tư thế luyện tập).

## 2. Phạm vi

Không thêm endpoint backend mới, không thêm thư viện mới, không sửa file core (`frontend/src/app/_layout.tsx`, `frontend/src/app/(tabs)/_layout.tsx`, `theme.ts`...) và không sửa `shared/constants/pose-rules.json`. Tận dụng `frontend/src/app/ai-trainer/_layout.tsx` có sẵn và API `GET /api/v1/exercises` qua `searchExercises`.

### 2.1. File thêm / sửa trong `frontend/`

| File | Hành động | Mô tả |
|---|---|---|
| `frontend/src/screens/ai-trainer/hub-logic.ts` | Tạo mới | Kiểu `AiHubFilter`, `AiHubExerciseItem`; các hàm thuần `normalizeSearchText`, `toAiHubItems`, `filterAiHubItems`, `formatAiMeta`, `formatModeBadge` và hằng `AI_CATALOG_PAGE_LIMIT = 100`, `MAX_AI_CATALOG_PAGES = 10` |
| `frontend/src/hooks/ai-trainer/useAiTrainerCatalog.ts` | Tạo mới | Hook React Query (`queryKey: ['ai-trainer', 'catalog']`) tự động phân trang `searchExercises({ limit: 100, cursor })` (tối đa 10 trang) và lọc bằng `toAiHubItems` |
| `frontend/src/screens/ai-trainer/AiTrainerEntryCard.tsx` | Tạo mới | Thẻ lối tắt `"AI Chỉnh tư thế"` bấm vào mở `/ai-trainer`; chỉ hiện khi người dùng có đủ quyền `ai:use` và `exercise:read`; đọc `me` từ prop hoặc cache `ME_QUERY_KEY` (`enabled: false`), tuyệt đối không gọi thêm API khi mount |
| `frontend/src/screens/ai-trainer/AiTrainerHubScreen.tsx` | Tạo mới | Màn hình `/ai-trainer` (cổng quyền `MeStates`, nút quay lại, banner thông báo riêng trên web, `FlatList` với `SearchBar` + chip lọc + danh sách `ListItem` bài hỗ trợ AI, đầy đủ trạng thái tải/lỗi/rỗng). Có thể tách component con cùng thư mục `screens/ai-trainer/` để giữ mỗi file ≤ 300 dòng, mỗi hàm ≤ 40 dòng |
| `frontend/src/app/ai-trainer/index.tsx` | Tạo mới | Route mỏng chỉ `export { default } from '@/screens/ai-trainer/AiTrainerHubScreen';` |
| `frontend/src/screens/home/HomeSections.tsx` | Sửa | Gắn `<AiTrainerEntryCard me={me} />` ngay sau `<InProgressCard />` và trước `<WeekGoalSection />` |
| `frontend/src/screens/exercise-wiki/ExerciseFilters.tsx` | Sửa | Gắn `<AiTrainerEntryCard />` ngay dưới `<ScanEntryTile />` |
| `frontend/__tests__/fe-ai-trainer-hub.test.tsx` | Tạo mới | Unit + component test phủ đủ `AIHUB-01`..`AIHUB-12` |

### 2.2. Logic thuần trong `hub-logic.ts`

- `type AiHubFilter = 'all' | 'reps' | 'isometric' | 'side' | 'front';`
- `type AiHubExerciseItem = { exercise: ExerciseSummary; rule: ExerciseRule; mode: ExerciseMode; view: 'side' | 'front' };`
- **`normalizeSearchText(text: string): string`**:
  - Chuyển về chữ thường, `normalize('NFD')`, xoá toàn bộ dấu tổ hợp (`[\u0300-\u036f]`), đổi `đ` → `d`, `trim()`.
- **`toAiHubItems(exercises: readonly ExerciseSummary[]): AiHubExerciseItem[]`**:
  - Duyệt `exercises` theo đúng thứ tự nhận từ server.
  - Chỉ giữ bài có `hasAiRules(exercise.slug)` (lấy `rule = getPoseRules(exercise.slug)`).
  - Loại trùng theo `exercise.slug` (giữ bản xuất hiện đầu tiên).
  - Gán `mode = rule.mode ?? 'reps'` và `view = rule.view`.
- **`filterAiHubItems(items: readonly AiHubExerciseItem[], query: string, filter: AiHubFilter): AiHubExerciseItem[]`**:
  - Lọc theo `filter`:
    - `'all'`: không lọc theo chế độ/góc quay.
    - `'reps'` / `'isometric'`: giữ `item.mode === filter`.
    - `'side'` / `'front'`: giữ `item.view === filter`.
  - Nếu `normalizeSearchText(query)` khác rỗng: giữ bài mà `normalizeSearchText(exercise.name)`, `normalizeSearchText(exercise.name_en ?? '')`, hoặc `normalizeSearchText(exercise.slug)` chứa chuỗi tìm kiếm.
- **Nhãn hiển thị tiếng Việt:**
  - `formatModeBadge('reps')` → `'Đếm rep'`; `formatModeBadge('isometric')` → `'Giữ tĩnh'`.
  - Góc quay: `'side'` → `'Quay ngang'`; `'front'` → `'Chính diện'`.
  - `formatAiMeta(item)` → `"{difficulty_name} · {viewLabel}"` (ví dụ `'Cơ bản · Quay ngang'`, `'Trung bình · Chính diện'`).

### 2.3. Hook `useAiTrainerCatalog(enabled: boolean)`

- `queryKey`: `['ai-trainer', 'catalog']`.
- Khi `enabled === false`: không gọi `searchExercises`.
- Khi `enabled === true`: lặp gọi `searchExercises({ limit: AI_CATALOG_PAGE_LIMIT, cursor })` (lần đầu không truyền `cursor` hoặc `cursor: undefined`), gom `page.data` vào mảng chung, tiếp tục nếu `page.pagination.has_more === true && page.pagination.next_cursor !== null` và số trang đã tải `< MAX_AI_CATALOG_PAGES` (10). Trả về `toAiHubItems(allExercises)`.

### 2.4. Thẻ lối tắt `AiTrainerEntryCard`

- Props: `{ me?: Me }`.
- Nếu prop `me` không được truyền, đọc cache từ `useQuery<Me>({ queryKey: ME_QUERY_KEY, enabled: false })` (giống `ScanEntryTile.tsx`) để **tuyệt đối không** tạo thêm request `/auth/me`.
- Chỉ hiển thị khi `me` có đồng thời quyền `'ai:use'` và `'exercise:read'`; thiếu một trong hai quyền hoặc chưa có `me` thì trả `null`.
- Cấu trúc hiển thị:
  - `Pressable` có `accessibilityRole="button"`, `accessibilityLabel="AI Chỉnh tư thế"`, phản hồi nhấn bằng `opacity` (không dịch chuyển bố cục).
  - Tiêu đề: **`AI Chỉnh tư thế`**.
  - Mô tả phụ: **`Chọn bài tập để camera AI đếm rep và chỉnh form`**.
  - Icon vector `Ionicons` (`body-outline`), không dùng emoji, màu lấy 100% từ `useTheme()`.
  - Khi bấm gọi `router.push('/ai-trainer')`.

### 2.5. Màn hình `/ai-trainer` (`AiTrainerHubScreen`)

- Bọc ngoài bằng `Screen` (`scroll={false}`) + thanh đầu màn có nút quay lại (`RoundIconButton` `accessibilityLabel="Quay lại"`, gọi `router.back()`) và tiêu đề **`AI Chỉnh tư thế`**.
- Cổng quyền qua `MeStates`:
  - Thiếu `'ai:use'` → `<EmptyState title="Bạn không có quyền dùng AI chỉnh tư thế" icon="lock-closed-outline" />`, không gọi `searchExercises`.
  - Có `'ai:use'` nhưng thiếu `'exercise:read'` → `<EmptyState title="Bạn không có quyền xem thư viện bài tập" icon="lock-closed-outline" />`, không gọi `searchExercises`.
- Khi đủ quyền:
  - Đang tải (`isPending`) → `<LoadingState label="Đang tải danh sách bài tập AI" />`.
  - Lỗi tải (`isError`) → `<ErrorState message={getErrorMessage(error)} onRetry={() => void query.refetch()} />`.
  - Thành công → `FlatList` (`testID="ai-hub-list"`) với `ListHeaderComponent` gồm:
    1. **Banner Web** (chỉ render khi `Platform.OS === 'web'`, `testID="ai-hub-web-notice"`): **`Camera AI realtime chỉ hỗ trợ trên ứng dụng điện thoại. Trên web bạn vẫn xem được hướng dẫn bài và dùng Phân tích video trong buổi tập.`**
    2. **`SearchBar`** (`placeholder="Tìm bài tập hỗ trợ AI..."`, `onCancel` hiện khi chuỗi tìm kiếm khác rỗng).
    3. **Hàng chip lọc** (`Tất cả`, `Đếm rep`, `Giữ tĩnh`, `Quay ngang`, `Chính diện`) dùng component `Chip` có sẵn (nếu cuộn ngang thì dùng `FlatList` hoặc hàng bọc `flexWrap: 'wrap'`, KHÔNG dùng `ScrollView` kèm `.map()` để đạt cổng `standards` UI mobile §10.7).
  - Mỗi dòng danh sách dùng `ListItem`:
    - `title={item.exercise.name}`
    - `meta={formatAiMeta(item)}`
    - `badge={formatModeBadge(item.mode)}`
    - `difficultyRank={item.exercise.difficulty_rank}`
    - `thumb={<MediaThumb size={96} uri={thumbUri} />}` (qua `useMediaUrl(item.exercise.thumbnail_media_id)`)
    - `showArrow`
    - `onPress={() => router.push('/ai-trainer/' + item.exercise.slug)}`
  - Khi danh sách sau lọc rỗng (`ListEmptyComponent`):
    - Nếu đang có từ khoá hoặc bộ lọc khác `'all'`: hiện `EmptyState` tiêu đề **`Không tìm thấy bài tập AI phù hợp`** kèm nút **`Xoá bộ lọc`** đặt lại `query = ''` và `filter = 'all'`.
    - Nếu danh sách gốc rỗng (không có bộ lọc): hiện `EmptyState` tiêu đề **`Chưa có bài tập hỗ trợ AI`**.

## 3. Ngoài phạm vi

- Không sửa `shared/constants/pose-rules.json`, `backend/`, `ai-services/`, `admin-web/`.
- Không sửa `frontend/src/app/_layout.tsx`, `frontend/src/app/(tabs)/_layout.tsx`, `frontend/src/styles/theme.ts` hay các file core trong `targets.py`.
- Không sửa các file test cũ trong `frontend/__tests__/`; mọi test hiện có phải tiếp tục pass 100%.
- Không thêm camera WebRTC trên trình duyệt web.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/frontend-standards.md` (§2, §5, §8.2, §8.3, §10.2, §10.7)
- `frontend/src/screens/equipment-scanner/ScanEntryTile.tsx`
- `frontend/src/screens/home/HomeSections.tsx`, `frontend/src/screens/exercise-wiki/ExerciseFilters.tsx`
- `frontend/src/screens/ai-trainer/AiTrainerScreen.tsx`, `frontend/src/utils/pose/rules.ts`
- `frontend/src/components/common/ListItem.tsx`, `frontend/src/components/common/Chip.tsx`

## 5. Test cases

Mỗi test phải bắt đầu tên bằng ID tương ứng (`it('AIHUB-01 ...')`).

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| AIHUB-01 | `toAiHubItems` | Truyền hỗn hợp bài có luật AI (`barbell-back-squat`, `plank`, lặp `plank`) và bài không có luật (`treadmill-run`) | Chỉ giữ `barbell-back-squat` (`mode: 'reps'`, `view: 'side'`) và 1 bản `plank` (`mode: 'isometric'`, `view: 'side'`), giữ nguyên thứ tự gốc |
| AIHUB-02 | `filterAiHubItems` | Tìm kiếm không dấu / hoa thường (`"hit dat"`, `"SQUAT"`, `"plank"`) theo `name`, `name_en` hoặc `slug` | Khớp đúng các bài tương ứng (`Hít đất`, `Squat với tạ đòn`, `Plank`) |
| AIHUB-03 | `filterAiHubItems` | Lọc theo từng chip `reps`, `isometric`, `side`, `front` và `all` | Trả đúng tập con khớp `mode` hoặc `view`; `all` trả toàn bộ |
| AIHUB-04 | `formatAiMeta`, `formatModeBadge` | Định dạng nhãn bài `reps` + `side`, `reps` + `front`, `isometric` + `side` | `formatModeBadge` trả `'Đếm rep'` / `'Giữ tĩnh'`; `formatAiMeta` trả đúng `'... · Quay ngang'` / `'... · Chính diện'` |
| AIHUB-05 | `AiTrainerEntryCard` trên `HomeScreen` | Người dùng có đủ `workout:manage_own`, `ai:use`, `exercise:read` | Hiện nút `'AI Chỉnh tư thế'` kèm mô tả; bấm mở `/ai-trainer`; không làm tăng số lượt gọi `getMe` |
| AIHUB-06 | `AiTrainerEntryCard` trên `HomeScreen` | Người dùng thiếu `ai:use` hoặc thiếu `exercise:read` | Không render nút `'AI Chỉnh tư thế'` |
| AIHUB-07 | `AiTrainerEntryCard` trên `ExploreScreen` | Có đủ `ai:use` + `exercise:read` vs thiếu `ai:use` | Đủ quyền thì hiện cả `'Quét thiết bị'` và `'AI Chỉnh tư thế'` (bấm mở `/ai-trainer`), thiếu `ai:use` thì ẩn cả hai; `searchExercises` vẫn chỉ gọi đúng 1 lần khi mở tab |
| AIHUB-08 | `AiTrainerHubScreen` (quyền) | Thiếu `ai:use` hoặc thiếu `exercise:read` | Hiện `EmptyState` khoá tương ứng, không gọi `searchExercises` |
| AIHUB-09 | `AiTrainerHubScreen` (phân trang & điều hướng) | `searchExercises` trả 2 trang (`has_more: true` với `next_cursor`, trang 2 `has_more: false`) gồm bài AI và bài thường | Tự tải đủ cả 2 trang, chỉ hiển thị bài có luật AI; bấm một bài (vd `Squat với tạ đòn`) gọi `router.push('/ai-trainer/barbell-back-squat')` |
| AIHUB-10 | `AiTrainerHubScreen` (tìm kiếm, lọc & rỗng) | Gõ từ khoá và bấm chip `'Giữ tĩnh'`, rồi gõ từ khoá không khớp và bấm `'Xoá bộ lọc'` | Lọc đúng danh sách; khi không khớp hiện `'Không tìm thấy bài tập AI phù hợp'`; bấm `'Xoá bộ lọc'` khôi phục danh sách đầy đủ |
| AIHUB-11 | `AiTrainerHubScreen` (lỗi mạng & banner Web) | (a) `searchExercises` trả lỗi rồi bấm `'Thử lại'` thành công; (b) giả lập `Platform.OS = 'web'` | (a) Hiện `ErrorState` rồi gọi lại API và hiện danh sách; (b) Hiện `testID="ai-hub-web-notice"` khi trên web và ẩn trên native (`ios`/`android`) |
| AIHUB-12 | Tương thích ngược | Toàn bộ suite test `fe-workout-home`, `fe-exercise-wiki-explore`, `fe-scan-entry`, `fe-ai-trainer-*` cũ | Pass 100% không cần chỉnh sửa file test cũ |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

- Không dùng màu viết cứng, không dùng `Touchable*`, không dùng emoji, không dùng `ScrollView` kèm `.map()` (dùng `flexWrap: 'wrap'` cho hàng chip lọc hoặc `FlatList`) để tuân thủ `frontend-standards.md` §10.7.
- Không thêm query param mới lên backend: `GET /api/v1/exercises` chỉ nhận `limit` (tối đa 100) và `cursor`, việc lọc bài có luật AI thực hiện phía client qua `hasAiRules(slug)` từ `@/utils/pose`.
- `AiTrainerEntryCard` trên `HomeSections` nhận `me` trực tiếp từ prop; trên `ExerciseFilters` đọc cache `ME_QUERY_KEY` với `enabled: false` (giống `ScanEntryTile.tsx`) nên không bao giờ phát sinh thêm lượt gọi `/auth/me`.
- Trên `Platform.OS === 'web'`, màn `/ai-trainer` vẫn cho xem danh sách và bấm vào màn chi tiết intro `/ai-trainer/<slug>`, chỉ hiển thị thêm banner giải thích rõ giới hạn camera realtime trên web.
