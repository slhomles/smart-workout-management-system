---
module: fe-exercise-gallery-rich
branch: feat/add-fe-exercise-gallery
commit_scope: fe-exercise-gallery-rich
owner: member2
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE Bộ sưu tập 4 ảnh S3 & Thông số Kỹ thuật Bài tập

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Tận dụng toàn bộ tài nguyên media đang có sẵn trên S3 cho mỗi bài tập (`demo.gif` + 2 ảnh người thật `image-0.jpg`, `image-1.jpg` + `thumbnail.jpg` mà API `GET /api/v1/exercises/{slug}` đã trả sẵn trong `detail.media`) để hiển thị **gallery chuyển xem giữa Ảnh động và Ảnh người thật**, đồng thời bổ sung đầy đủ **thông số kỹ thuật bài tập** (loại bài, cơ học đa khớp/cô lập, hướng lực đẩy/kéo, đơn/đôi, chỉ số MET, hỗ trợ AI Camera + góc quay) và **thanh mức độ kích hoạt từng nhóm cơ (`activation_ratio`)** theo phong cách tối giản, chuyên nghiệp của `docs/ui-refs/pro-dark/` (`01-fitai-exercises.jpg`, `03-skulpt-overview.jpg`). Thuộc chức năng 1 (Exercise Wiki).

## 2. Phạm vi

Không sửa backend hay database (`ExerciseDetailResponse` đã trả đủ `media`, `category`, `mechanic`, `force_type`, `is_unilateral`, `met_value`, `supports_ai_tracking`, `muscles[].activation_ratio`). Không sửa file core, không thêm thư viện ngoài.

### 2.1. File thêm / sửa trong `frontend/`

| File | Hành động | Mô tả |
|---|---|---|
| `frontend/src/screens/exercise-wiki/media-gallery.ts` | Tạo mới | Kiểu `GallerySlide`, hàm thuần `buildExerciseGallery(media: ExerciseMedia[]): GallerySlide[]` và các hàm định dạng thông số kỹ thuật (`formatCategory`, `formatMechanic`, `formatForceType`, `formatMetValue`, `formatActivationPct`) |
| `frontend/src/screens/exercise-wiki/ExerciseMediaGallery.tsx` | Tạo mới | Bộ xem ảnh đa phương tiện trên nền `theme.mediaCanvas` sắc nét: tải lười slide đang xem qua `useMediaUrl(activeSlide.media_id)`, thanh chuyển tab/pill (`Ảnh động`, `Người thật 1`, `Người thật 2`...), chỉ báo `1/3`, nút `Ảnh trước` / `Ảnh sau` khi có `>= 2` slide |
| `frontend/src/screens/exercise-wiki/ExerciseSpecBadges.tsx` | Tạo mới | Lưới thông số kỹ thuật gọn (Loại bài · Cơ học · Hướng lực · Từng bên/Hai bên · MET · AI Camera kèm góc quay từ `getPoseRules(slug)` nếu có) |
| `frontend/src/screens/exercise-wiki/DetailSections.tsx` | Nâng cấp | Giữ nguyên 100% tiêu đề section và các dòng text cũ (`Cơ chính: ...`, `Cơ phụ: ...`, `1. ...`) để pass `FEWIKI-12`; bổ sung danh sách **thanh phần trăm kích hoạt cơ** trực quan (`activation_ratio`, vd `Lưng xô · 100%`, `Lưng giữa · 60%`) trong `MuscleSection` và thẻ gọn viền mảnh cho từng bước / lỗi sai |
| `frontend/src/screens/exercise-wiki/DetailContent.tsx` | Nâng cấp | Thay `HeroMedia` (chỉ lấy 1 GIF) bằng `ExerciseMediaGallery`; gắn `ExerciseSpecBadges` ngay dưới phần giới thiệu bài tập; giữ nguyên thứ tự các section và nút `"Tập với AI"` |
| `frontend/__tests__/fe-exercise-gallery-rich.test.tsx` | Tạo mới | Unit + component test phủ toàn bộ `FEGAL-01`..`FEGAL-14` |

### 2.2. Quy tắc xây dựng Gallery từ `detail.media` (`buildExerciseGallery`)

- Bỏ qua các mục có `media_role === 'video'` (chưa có player video).
- Sắp xếp danh sách đầu ra theo thứ tự ưu tiên:
  1. **Ảnh động (`gif`):** lấy `gif` chính (`is_primary === true`) trước, sau đó các `gif` còn lại theo `display_order` tăng dần. Nhãn mặc định: `item.caption?.trim() || 'Ảnh động'` (nếu nhiều hơn 1 GIF không caption: `'Ảnh động 1'`, `'Ảnh động 2'`).
  2. **Ảnh người thật (`image`):** toàn bộ mục `media_role === 'image'` sắp theo `display_order` tăng dần (ổn định theo thứ tự gốc). Nhãn mặc định: `item.caption?.trim() || 'Người thật ' + (idx + 1)` (ví dụ `image-0.jpg` → `'Người thật 1'`, `image-1.jpg` → `'Người thật 2'`).
  3. **Ảnh thu nhỏ (`thumbnail`):** CHỈ đưa vào gallery khi bài **không có `gif` và không có `image`** (tránh trùng khung đầu của GIF; giữ nguyên hành vi fallback cho `FEWIKI-13 (b)`). Nhãn mặc định: `item.caption?.trim() || 'Ảnh minh hoạ'`.
- Nếu `media` rỗng hoặc toàn `video` → trả `[]` (`ExerciseMediaGallery` hiển thị khối `"Chưa có ảnh"` giống trước).

### 2.3. Tải lười (Lazy Fetch) để tối ưu băng thông & giữ pass `FEWIKI-13 (a)`

- `ExerciseMediaGallery` CHỈ gọi `useMediaUrl(activeSlide?.media_id ?? null)` cho **đúng slide đang được chọn** (mặc định index `0` — tức là GIF đầu tiên nếu có!).
- Khi người dùng bấm pill chuyển slide (vd `'Người thật 1'`, `'Người thật 2'`) hoặc bấm nút `'Ảnh sau'` / `'Ảnh trước'`, `activeIndex` đổi → `useMediaUrl` mới gọi `getMedia` cho `media_id` của ảnh người thật đó (React Query tự cache nên chuyển qua lại không gọi lại mạng).
- Nếu bài chỉ có 1 slide (như fixture cũ chỉ có `[thumbnail, gif]` → gallery có đúng 1 slide `[gif]`): ẩn thanh tab chuyển slide và nút trước/sau để giao diện gọn tối đa.
- Nếu `useMediaUrl` trả `null` (404 / lỗi tải ảnh): vẫn hiện `"Chưa có ảnh"` sạch sẽ, không hiện lỗi đỏ hay nút "Thử lại" (khớp `FEWIKI-13 (d)`).

### 2.4. Nhãn tiếng Việt cho thông số kỹ thuật (`ExerciseSpecBadges`)

- `category`: `'strength' → 'Sức mạnh'`, `'cardio' → 'Cardio'`, `'flexibility' → 'Giãn cơ'`, `'plyometrics' → 'Bật nhảy'`, `'warmup' → 'Khởi động'`, `'mobility' → 'Linh hoạt'` (giá trị lạ thì giữ nguyên chuỗi hoặc fallback an toàn).
- `mechanic`: `'compound' → 'Đa khớp'`, `'isolation' → 'Cô lập'`, `null` → ẩn.
- `force_type`: `'push' → 'Đẩy'`, `'pull' → 'Kéo'`, `'static' → 'Giữ tĩnh'`, `null` → ẩn.
- `is_unilateral`: `true` → hiện chip `'Từng bên'`; `false` → hiện `'Hai bên'`.
- `met_value`: khác `null` → hiện `'MET ' + formatNumber(met_value, 1)` (ví dụ `'MET 5,0'`).
- AI hỗ trợ: khi `supports_ai_tracking === true` và có `rule = getPoseRules(slug)` → hiện chip gọn `'AI · ' + (rule.mode === 'isometric' ? 'Giữ tĩnh' : 'Đếm rep')`.

## 3. Ngoài phạm vi

- Không sửa `backend/`, `database/`, `ai-services/`, `shared/constants/pose-rules.json`.
- Không sửa `pickHeroMedia` trong `wiki-utils.ts` (giữ nguyên cho mọi test `fe-exercise-wiki-utils.test.ts` cũ).
- Không sửa các file test cũ trong `frontend/__tests__/`.
- Không cài thêm thư viện video player hay carousel ngoài.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/ui-refs/pro-dark/README.md` và `03-skulpt-overview.jpg`
- `docs/guides/frontend-standards.md` (§5, §6, §10.7)
- `frontend/src/screens/exercise-wiki/{DetailContent,DetailSections,wiki-utils}.tsx`
- `frontend/src/types/exercise-wiki.ts`, `frontend/__tests__/fe-exercise-wiki-detail.test.tsx`

## 5. Test cases

Mỗi test phải bắt đầu tên bằng ID tương ứng (`it('FEGAL-01 ...')`).

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FEGAL-01 | `buildExerciseGallery` | Bài có đủ 4 media giống S3 thật: `[thumbnail, image-0, image-1, gif]` | Trả đúng 3 slide theo thứ tự `[gif ('Ảnh động'), image-0 ('Người thật 1'), image-1 ('Người thật 2')]`, loại `thumbnail` trùng |
| FEGAL-02 | `buildExerciseGallery` | Ảnh có `caption` tuỳ chỉnh (vd `'Tư thế hạ người'`) | Dùng `caption` làm nhãn slide thay cho nhãn mặc định |
| FEGAL-03 | `buildExerciseGallery` | Bài chỉ có `thumbnail` (không có `gif` và `image`) | Trả 1 slide `[thumbnail ('Ảnh minh hoạ')]` |
| FEGAL-04 | `buildExerciseGallery` | Bài chỉ có `video` hoặc mảng rỗng | Trả `[]` |
| FEGAL-05 | `ExerciseMediaGallery` (tải lười) | Mở màn chi tiết của bài có 4 media `[thumbnail, gif, image-0, image-1]` | Lúc đầu CHỈ gọi `getMedia(gif)` (không gọi `thumbnail`, `image-0`, `image-1`), hiện bộ chuyển `1 / 3` và các tab `'Ảnh động'`, `'Người thật 1'`, `'Người thật 2'` |
| FEGAL-06 | `ExerciseMediaGallery` (chuyển ảnh người thật) | Bấm tab `'Người thật 1'` rồi bấm `'Người thật 2'` | Gọi `getMedia(image-0)` rồi `getMedia(image-1)`, hiển thị đúng ảnh tương ứng và cập nhật chỉ báo `2 / 3`, `3 / 3` |
| FEGAL-07 | `ExerciseMediaGallery` (nút trước/sau) | Bấm nút `'Ảnh sau'` từ slide 1 → 2 → 3 → quay vòng về 1, và `'Ảnh trước'` từ 1 → 3 | Chuyển slide vòng tròn chính xác, cập nhật ảnh hiển thị |
| FEGAL-08 | `ExerciseMediaGallery` (chỉ 1 slide) | Bài chỉ có 1 GIF (không có ảnh `image`) | Ẩn nút `'Ảnh trước'`/`'Ảnh sau'` và thanh tab chuyển slide, hiện sạch đúng 1 ảnh |
| FEGAL-09 | `ExerciseSpecBadges` | Bài `barbell-back-squat` (`strength`, `compound`, `push`, `is_unilateral: false`, `met_value: 5.0`, `supports_ai_tracking: true`) | Hiển thị đủ `'Sức mạnh'`, `'Đa khớp'`, `'Đẩy'`, `'Hai bên'`, `'MET 5,0'`, `'AI · Đếm rep'` |
| FEGAL-10 | `ExerciseSpecBadges` | Bài `dumbbell-row` (`is_unilateral: true`, `mechanic: null`, `force_type: null`, `met_value: null`) | Hiển thị `'Từng bên'`, ẩn các mục `null` gọn gàng không in chữ `null`/`undefined` |
| FEGAL-11 | `ExerciseSpecBadges` | Bài `plank` (`supports_ai_tracking: true`, `mode: 'isometric'`) | Hiển thị nhãn `'AI · Giữ tĩnh'` |
| FEGAL-12 | `MuscleSection` (thanh kích hoạt) | Bài có cơ chính (`activation_ratio: 1.0`), cơ phụ (`0.6`) | Giữ nguyên chữ `'Cơ chính: ...'`, `'Cơ phụ: ...'` VÀ hiển thị đúng nhãn phần trăm kích hoạt (`100%`, `60%`) kèm thanh trực quan |
| FEGAL-13 | `ExerciseDetailScreen` đầy đủ | Render màn chi tiết với bài có 4 media + thông số kỹ thuật + nhóm cơ có `activation_ratio` | Hiển thị đồng thời gallery (chuyển được sang ảnh người thật), khối thông số kỹ thuật, thanh kích hoạt cơ, các bước và lỗi sai |
| FEGAL-14 | Tương thích ngược | Toàn bộ suite `fe-exercise-wiki-detail`, `fe-exercise-wiki-utils`, `fe-exercise-wiki-alternatives` cũ | Pass 100% không cần chỉnh sửa file test cũ |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

- Không dùng `ScrollView` kèm `.map()` trong các file `.tsx` mới/sửa (dùng `flexWrap: 'wrap'` hoặc `FlatList` theo `frontend-standards.md` §10.7).
- Mọi màu sắc, cỡ chữ, bo góc, khoảng cách lấy 100% từ `@/styles/theme` (không mã màu viết cứng, không emoji).
- Khi bài đổi sang `slug` khác, `ExerciseMediaGallery` tự reset `activeIndex` về `0` (dùng `key={detail.id}` hoặc reset theo `media`).
