# Bộ ảnh mẫu giao diện chuyên nghiệp (`pro-dark`)

> Nguồn tham khảo thiết kế trực quan cho đợt nâng cấp giao diện mobile app Smart Workout AI (chốt 03/12/2026).
> Mục tiêu: **tối giản, sắc nét, mật độ thông tin hợp lý, cỡ chữ gọn**, thay thế phong cách chữ to / gradient rực cũ ở `docs/ui-refs/home-workout/`.

## Danh sách ảnh mẫu

| File | Màn hình tham khảo | Điểm áp dụng | Điểm KHÔNG lấy |
|---|---|---|---|
| `01-fitai-exercises.jpg` | Danh sách bài tập (FitAI) | Nền obsidian tối, viền mảnh, cỡ chữ gọn (15px tên bài / 12px phụ), thumbnail vuông `64×64` nền trắng bo góc `12`, hàng chỉ báo gọn (thanh độ khó + icon AI/loại bài), mục **Bài tập gần đây** + `"Xoá gần đây"`, thanh tab bar gọn. | Nút `"Dùng thử miễn phí"`, nút tròn chatbot AI nổi (FAB), nút `"+Bài tập tùy chỉnh"`, dấu sao yêu thích chưa có API. |
| `02-fitai-workouts.jpg` | Danh sách buổi tập / giáo án (FitAI) | Hàng 2 nút hành động song song gọn, thẻ buổi tập/giáo án nền `surface` có viền mảnh `border`, hàng tiêu đề + nút `"Bắt đầu"` viền mảnh gọn bên phải, strip badge/pill nhóm cơ & tóm tắt bài gọn gàng. | Nút `"Tạo bằng AI"`, `"Dùng thử miễn phí"`, nút 3 chấm khi chưa có hành động phụ. |
| `03-skulpt-overview.jpg` | Tổng quan + Chi tiết bài tập + Lịch tuần (Skulpt) | Thang cỡ chữ gọn, mật độ cao nhưng thoáng, lịch tuần tối giản tương phản cao, màn **Chi tiết bài tập** có khung media nền trắng sắc nét ở trên + pill nhóm cơ + phân nhóm nội dung rõ ràng. | Màu xanh neon chanh (`#B4FF00`) — giữ bảng màu thương hiệu Cobalt-Slate của dự án. |

## Hệ thiết kế chuẩn hoá (áp dụng trong `frontend/src/styles/theme.ts`)

### 1. Bảng màu (Đơn giản, chuyên nghiệp, tương phản cao)

- **Chế độ mặc định:** `dark` (Obsidian Pro), cho phép người dùng đổi sang `light` (Slate Clean) hoặc `system` ở tab Cá nhân.
- **Màu thương hiệu giữ ổn định (tương thích `MuscleHeatmap` & toàn bộ test cũ):**
  - `primary`: `#1E5EFF` (Cobalt chuyên nghiệp)
  - `badgeYellow`: `#FFD84D`
  - `flame`: `#FF4D4F`
  - `accentSuccess`: `#22C55E`
  - `mediaCanvas`: `#FFFFFF` *(nền trắng sạch bắt buộc phía sau ảnh GIF / ảnh người thật / minh hoạ giải phẫu trong `MediaThumb` và `ExerciseMediaGallery` để hình luôn sắc nét trên nền tối)*
- **Dark (Obsidian Pro):**
  - `background`: `#090C12`
  - `surface`: `#121722`
  - `surfaceMuted`: `#1A2130`
  - `border` / `divider`: `#222A3A`
  - `primarySoft`: `#162344`
  - `text`: `#F4F7FB`
  - `textMuted`: `#8B95A8`
  - `primaryGradient`: `['#2B6BFF', '#1E5EFF']` *(tiết chế, không dùng cyan chói `#19C6FF`)*
  - `heroGradient`: `['#182442', '#121722']` *(slate-navy chuyên nghiệp)*
  - `orangeGradient`: `['#2B2118', '#1A1614']` *(trầm, giữ độ tương phản chữ trắng)*
- **Light (Slate Clean):**
  - `background`: `#F6F8FB`
  - `surface`: `#FFFFFF`
  - `surfaceMuted`: `#EEF2F7`
  - `border` / `divider`: `#E2E8F0`
  - `primarySoft`: `#EAF0FF`
  - `text`: `#0F172A`
  - `textMuted`: `#64748B`
  - `primaryGradient`: `['#2B6BFF', '#1E5EFF']`
  - `heroGradient`: `['#1D3B8B', '#142654']`
  - `orangeGradient`: `['#C2410C', '#9A3412']`

### 2. Thang cỡ chữ & kích thước gọn (so sánh Cũ → Mới)

| Token | Cũ (`home-workout`) | Mới (`pro-dark`) |
|---|---:|---:|
| `typography.display` | `28 / 34` (UPPERCASE) | **`21 / 27`** (không ép UPPERCASE) |
| `typography.title` | `22 / 28` | **`18 / 24`** |
| `typography.itemTitle` | `18 / 24` | **`15 / 20`** |
| `typography.body` | `16 / 22` | **`14 / 20`** |
| `typography.meta` | `15 / 20` | **`12 / 17`** |
| `typography.label` | `13 / 18` | **`11 / 15`** |
| `typography.button` | `17 / 22` | **`15 / 20`** |
| `typography.number` | `40 / 46` | **`30 / 36`** |
| `typography.numberXL` | `64 / 72` | **`48 / 54`** |
| `sizes.button` | `56` | **`46`** |
| `sizes.thumb` | `104` | **`64`** |
| `sizes.thumbSmall` | `64` | **`48`** |
| `sizes.tabIcon` | `26` | **`22`** |
| `radius.card / hero / thumb / icon` | `20 / 24 / 20 / 12` | **`14 / 18 / 12 / 10`** |
| `spacing.xs / sm / md / lg / xl / section` | `4 / 8 / 12 / 16 / 20 / 32` | **`4 / 6 / 10 / 14 / 18 / 24`** |

## Tài nguyên media S3 hiện có cho mỗi bài tập

DB Staging (`catalog.exercise_media`) đã lưu sẵn **4 media** cho mỗi bài tập (API `GET /api/v1/exercises/{slug}` đã trả đủ mảng `media`):
- `demo.gif` (`media_role: 'gif'`) — ảnh động mô phỏng động tác
- `image-0.jpg` (`media_role: 'image'`, `display_order: 0`) — ảnh người thật tư thế bắt đầu
- `image-1.jpg` (`media_role: 'image'`, `display_order: 1`) — ảnh người thật tư thế kết thúc
- `thumbnail.jpg` (`media_role: 'thumbnail'`) — ảnh thu nhỏ cho danh sách

Màn chi tiết bài tập PHẢI tận dụng hiển thị cả **Ảnh động (`gif`)** lẫn **Ảnh người thật (`image-0`, `image-1`)** theo dạng gallery chuyển slide tải lười (mặc định tải slide đầu trước, bấm chuyển mới tải ảnh tiếp theo để tiết kiệm băng thông và giữ tương thích test `FEWIKI-13`).
