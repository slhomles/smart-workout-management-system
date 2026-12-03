---
module: fe-explore-pro-list
branch: feat/add-fe-explore-pro-list
commit_scope: fe-explore-pro-list
owner: member3
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE Màn Khám phá & Danh sách Bài tập Gọn Chuyên nghiệp

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Nâng cấp tab **Khám phá** (`ExploreScreen`) theo bố cục gọn gàng, mật độ thông tin sắc nét của ảnh mẫu `docs/ui-refs/pro-dark/01-fitai-exercises.jpg`: thu gọn thumbnail bài tập từ `96×96` về `64×64` nền trắng, bổ sung chỉ báo loại bài + AI trực quan trên mỗi dòng bài tập, gom 2 lối tắt **Quét thiết bị** và **AI Chỉnh tư thế** gọn thành hàng hành động tinh tế, thêm mục **"Bài tập gần đây"** (kèm `"Xoá gần đây"`) và tinh gọn khoảng cách bộ lọc để danh sách bài hiển thị được nhiều hơn trên một màn hình. Thuộc chức năng 1 (Exercise Wiki).

## 2. Phạm vi

Không thêm endpoint backend mới, không sửa file core (`targets.py`), không thêm thư viện ngoài, không sửa `shared/constants/pose-rules.json`.

### 2.1. File thêm / sửa trong `frontend/`

| File | Hành động | Mô tả |
|---|---|---|
| `frontend/src/store/recent-exercises.ts` | Tạo mới | Store Zustand `useRecentExercises` giữ tối đa **5** `ExerciseSummary` xem gần nhất (dedupe theo `slug`, mới nhất lên đầu, hàm `addRecent(exercise)`, `clearRecent()`, `MAX_RECENT_EXERCISES = 5`) |
| `frontend/src/screens/exercise-wiki/RecentExercisesSection.tsx` | Tạo mới | Mục **`Bài tập gần đây`** kèm nút **`Xoá gần đây`** (ẩn hoàn toàn khi danh sách gần đây rỗng hoặc khi người dùng đang tìm kiếm / bật bộ lọc) |
| `frontend/src/screens/exercise-wiki/ExerciseResultItem.tsx` | Nâng cấp | Thumbnail gọn `64×64` (`sizes.thumb`), giữ `title={exercise.name}`, `meta={exercise.difficulty_name}`, `difficultyRank={exercise.difficulty_rank}`; thêm hàng chỉ báo gọn (`subtitleExtra`): pill loại bài (`Sức mạnh` / `Cardio` / `Giãn cơ`...) và badge icon nhỏ **`AI`** khi `hasAiRules(exercise.slug)`; bấm gọi `addRecent(exercise)` rồi `router.push('/exercises/' + exercise.slug)` |
| `frontend/src/screens/exercise-wiki/ExerciseFilters.tsx` | Nâng cấp | Gom `ScanEntryTile` + `AiTrainerEntryCard` thành hàng lối tắt gọn gàng, thu gọn padding/spacing của các mục bộ lọc (giữ nguyên toàn bộ tiêu đề `Nhóm cơ`, `Thiết bị`, `Cấp độ tối đa`, thứ tự nút và quyền ẩn/hiện để pass 100% `FEWIKI-04`, `FEWIKI-05`) |
| `frontend/src/screens/exercise-wiki/ExploreScreen.tsx` | Nâng cấp | Gắn `RecentExercisesSection` (trước danh sách chính khi không tìm kiếm/lọc) và tiêu đề phụ **`Tất cả bài tập`** gọn giống ảnh mẫu `01-fitai-exercises.jpg` |
| `frontend/src/screens/equipment-scanner/ScanEntryTile.tsx`, `frontend/src/screens/ai-trainer/AiTrainerEntryCard.tsx` | Tinh chỉnh nhẹ | Hỗ trợ prop tuỳ chọn `compact?: boolean` để hiển thị gọn đẹp thành cặp 2 cột trên màn Khám phá mà không ảnh hưởng kiểu đầy đủ ở màn Home |
| `frontend/__tests__/fe-explore-pro-list.test.tsx` | Tạo mới | Unit + component test phủ toàn bộ `FEXP-01`..`FEXP-12` |

### 2.2. Quy tắc chi tiết & Tương thích ngược bắt buộc

- **Cỡ ảnh thumbnail & hàng chỉ báo (`ExerciseResultItem`):**
  - `RESULT_THUMB_SIZE = 64` (dùng `sizes.thumb` từ `theme.ts`).
  - `meta` PHẢI giữ đúng `exercise.difficulty_name` (không ghép thêm chữ khác vào `meta`) để khớp tuyệt đối `FEWIKI-05` (`getAllByText('Cơ bản')` và `getAllByText('Trung cấp')`).
  - Hàng chỉ báo nhỏ dưới/cạnh độ khó:
    - Nếu `hasAiRules(exercise.slug)` là `true` → hiện badge nhỏ `accessibilityLabel="Hỗ trợ AI"` với nhãn chữ **`AI`**.
    - Hiện nhãn gọn loại bài theo `exercise.category` (`strength → 'Sức mạnh'`, `cardio → 'Cardio'`, `flexibility → 'Giãn cơ'`, `plyometrics → 'Bật nhảy'`, `warmup → 'Khởi động'`, `mobility → 'Linh hoạt'`).
- **Mục `"Bài tập gần đây"`:**
  - Mặc định store rỗng `[]` → trên lần mở đầu tiên hoàn toàn không render mục `"Bài tập gần đây"`, nên `FEWIKI-05` vẫn thấy chính xác danh sách bài từ server không bị lặp tên!
  - Khi người dùng bấm một bài → `addRecent(exercise)` đưa bài đó lên đầu danh sách (nếu đã tồn tại cùng `slug` thì di chuyển lên đầu không trùng; cắt tối đa 5 phần tử).
  - Khi store có `>= 1` bài VÀ người dùng không nhập từ khoá (`q.trim() === ''`) VÀ không chọn bộ lọc nào → hiển thị tiêu đề **`Bài tập gần đây`**, nút **`Xoá gần đây`** (`accessibilityRole="button"`), và các dòng bài gọn (bấm mở `/exercises/{slug}`).
  - Bấm **`Xoá gần đây`** gọi `clearRecent()` và ẩn ngay cả mục.

## 3. Ngoài phạm vi

- Không thêm nút yêu thích (dấu sao), nút `"+Bài tập tùy chỉnh"` hay nút `"Dùng thử miễn phí"` vì chưa có API backend.
- Không sửa `backend/`, `ai-services/`, `shared/constants/pose-rules.json` hay file core.
- Không sửa bất kỳ file test cũ nào trong `frontend/__tests__/`.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/ui-refs/pro-dark/README.md` và `docs/ui-refs/pro-dark/01-fitai-exercises.jpg`
- `docs/guides/frontend-standards.md` (§5, §6, §10.7)
- `frontend/src/screens/exercise-wiki/{ExploreScreen,ExerciseFilters,ExerciseResultItem}.tsx`
- `frontend/__tests__/fe-exercise-wiki-explore.test.tsx`, `frontend/__tests__/fe-ai-trainer-hub.test.tsx`

## 5. Test cases

Mỗi test phải bắt đầu tên bằng ID tương ứng (`it('FEXP-01 ...')`).

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FEXP-01 | `useRecentExercises` | Thêm 1 bài, thêm bài trùng `slug`, thêm đủ 7 bài khác nhau | Bài trùng đẩy lên đầu không lặp; danh sách luôn giới hạn tối đa `5` bài gần nhất; `clearRecent()` đưa về `[]` |
| FEXP-02 | `ExerciseResultItem` | Bài hỗ trợ AI (`barbell-back-squat`, `category: 'strength'`) | Hiển thị ảnh kích thước `64`, tên bài, `difficulty_name`, `DifficultyBolts`, nhãn loại `'Sức mạnh'` và badge `'AI'` (`accessibilityLabel="Hỗ trợ AI"`) |
| FEXP-03 | `ExerciseResultItem` | Bài không có luật AI (`lat-pulldown`, `category: 'strength'`) | Không hiện badge `'AI'`, vẫn hiện nhãn `'Sức mạnh'` và độ khó |
| FEXP-04 | `ExerciseResultItem` (nhấn mở) | Bấm vào 1 bài trong kết quả | Gọi `addRecent` lưu bài vào store và `router.push('/exercises/' + slug)` |
| FEXP-05 | `RecentExercisesSection` | Store rỗng vs có 2 bài gần đây | Store rỗng trả `null` (không hiện tiêu đề `'Bài tập gần đây'`); có 2 bài thì hiện tiêu đề, nút `'Xoá gần đây'` và đủ 2 bài theo thứ tự mới nhất trước |
| FEXP-06 | `RecentExercisesSection` (xoá) | Bấm nút `'Xoá gần đây'` | Gọi `clearRecent()`, toàn bộ mục `'Bài tập gần đây'` biến mất ngay |
| FEXP-07 | `ExploreScreen` (ẩn khi lọc/tìm) | Đang có 2 bài gần đây; người dùng gõ từ khoá tìm kiếm hoặc chọn 1 chip lọc | Ẩn mục `'Bài tập gần đây'` trong lúc lọc/tìm; xoá từ khoá/bộ lọc thì hiện lại |
| FEXP-08 | `ExploreScreen` (tiêu đề danh sách) | Mở màn Khám phá có quyền `exercise:read` | Hiển thị mục `'Tất cả bài tập'` ngay phía trên kết quả bài tập |
| FEXP-09 | `ExerciseFilters` (2 lối tắt gọn) | Đủ quyền `ai:use` + `exercise:read` vs thiếu `ai:use` | Đủ quyền hiện cả `'Quét thiết bị'` và `'AI Chỉnh tư thế'` ở bố cục gọn; thiếu `ai:use` ẩn cả hai, không tăng số lượt gọi `getMe`/`searchExercises` |
| FEXP-10 | `RecentExercisesSection` (bấm mở chi tiết) | Bấm 1 bài trong mục `'Bài tập gần đây'` | Điều hướng tới `/exercises/{slug}` |
| FEXP-11 | `formatExerciseCategory` | Đủ các giá trị `strength`, `cardio`, `flexibility`, `plyometrics`, `warmup`, `mobility` | Ánh xạ đúng tiếng Việt ngắn gọn, không trả `undefined` |
| FEXP-12 | Tương thích ngược | Toàn bộ suite `fe-exercise-wiki-*`, `fe-scan-entry`, `fe-ai-trainer-hub` cũ | Pass 100% không cần chỉnh sửa file test cũ |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

- Không dùng `ScrollView` kèm `.map()`, không dùng `Touchable*`, không mã màu cứng, không emoji (`frontend-standards.md` §10.7).
- `useRecentExercises` reset sạch dễ dàng trong `beforeEach` của test (`useRecentExercises.getState().clearRecent()`).
- Giữ toàn bộ nhãn `Nhóm cơ`, `Thiết bị`, `Cấp độ tối đa`, `Ô tìm kiếm` nguyên vẹn để `FEWIKI-04..09` pass 100%.
