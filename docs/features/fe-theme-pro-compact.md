---
module: fe-theme-pro-compact
branch: feat/add-fe-theme-pro-compact
commit_scope: fe-theme-pro-compact
owner: phuc
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: yes
allow_new_dependencies: no
---

# Module: FE Hệ giao diện Chuyên nghiệp & Cỡ chữ Gọn (`pro-dark`)

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Nâng cấp nền tảng giao diện (`theme.ts`, thanh tab, `StatusBar`, các component dùng chung và cài đặt chủ đề Sáng/Tối) của ứng dụng di động sang phong cách **tối giản, chuyên nghiệp, cỡ chữ và mật độ nội dung gọn gàng** tham chiếu bộ ảnh mẫu `docs/ui-refs/pro-dark/` (`01-fitai-exercises.jpg`, `02-fitai-workouts.jpg`, `03-skulpt-overview.jpg`), khắc phục tình trạng cỡ chữ, thumbnail và nút hiện tại quá to, gradient quá sặc sỡ.

## 2. Phạm vi

Module được phép sửa file core (`allow_core_changes: yes`): chỉ `frontend/src/styles/theme.ts`, `frontend/src/app/_layout.tsx`, `frontend/src/app/(tabs)/_layout.tsx`. KHÔNG thêm thư viện vào `frontend/package.json` (`allow_new_dependencies: no`), KHÔNG sửa `backend/`, `ai-services/`, `admin-web/`, `shared/`.

### 2.1. File thêm / sửa trong `frontend/`

| File | Hành động | Mô tả |
|---|---|---|
| `frontend/src/store/theme-mode.ts` | Tạo mới | Store Zustand `useThemeMode`: chế độ `'dark' \| 'light' \| 'system'` (mặc định `'dark'`), lưu bền vững (SecureStore trên native / `localStorage` trên web, fallback bộ nhớ an toàn khi test), hàm `setMode`, `hydrate`, `cycleMode`, `themeModeLabel` (`'Tối'` / `'Sáng'` / `'Theo hệ thống'`) |
| `frontend/src/styles/theme.ts` | Nâng cấp | Cập nhật bảng màu Obsidian Pro (dark) & Slate Clean (light), thêm token `border`, `mediaCanvas`, `accentSuccess`, `surfaceElevated`; thu gọn toàn bộ `typography`, `sizes`, `radius`, `spacing` theo bảng `docs/ui-refs/pro-dark/README.md`; `useTheme()` đọc `useThemeMode` + `useColorScheme()` |
| `frontend/src/app/_layout.tsx` | Cập nhật nhẹ | Gọi `useThemeMode.hydrate()` khi khởi động; chỉnh `<StatusBar style={isDark ? 'light' : 'dark'} />` khớp chế độ màu hiện tại |
| `frontend/src/app/(tabs)/_layout.tsx` | Cập nhật nhẹ | Thanh tab bar gọn theo ảnh mẫu (`01-fitai-exercises.jpg`, `02-fitai-workouts.jpg`): nền `theme.surface`, viền trên hairline `theme.border`, icon `sizes.tabIcon` (`22`), chữ nhãn gọn (`11`) |
| `frontend/src/components/common/MediaThumb.tsx` | Nâng cấp | Nền `theme.mediaCanvas` (`#FFFFFF`) có viền mảnh `theme.border` để ảnh minh hoạ / ảnh người thật luôn sắc nét trên nền tối; `size` mặc định `sizes.thumb` (`64`) |
| `frontend/src/components/common/ListItem.tsx` | Nâng cấp | Mật độ gọn (`paddingVertical: spacing.xs`, `gap: spacing.md`), đổi nút mũi tên đen tròn to sang chevron gọn tinh tế (`chevron-forward`, màu `theme.textMuted`); thêm prop tuỳ chọn `subtitleExtra?: ReactNode` để module danh sách bài gắn hàng chỉ báo gọn |
| `frontend/src/components/common/DifficultyBolts.tsx` | Nâng cấp | Hiển thị 3 thanh mức độ khó gọn hiện đại (như thanh cường độ ở ảnh mẫu `01-fitai-exercises.jpg`), giữ nguyên `accessibilityLabel="Độ khó {filled}/{max}"` |
| `frontend/src/components/common/HeroCard.tsx` | Nâng cấp | Bố cục thẻ chuyên nghiệp gọn hơn (`padding: spacing.lg`, viền mảnh `theme.border`, icon stat 34px thay vì 40px, màu slate-navy tiết chế từ `theme.heroGradient`) |
| `frontend/src/components/common/GradientButton.tsx`, `Chip.tsx`, `SearchBar.tsx`, `SectionHeader.tsx`, `ScreenHeader.tsx` | Tinh chỉnh nhẹ | Dùng đúng `sizes.button` (`46`), `radius`, `spacing`, `border` mảnh, giữ nguyên toàn bộ props, `accessibilityRole` và nhãn trợ năng hiện có |
| `frontend/src/screens/profile/ProfileSettings.tsx` | Mở rộng nhẹ | Thêm dòng `SettingsRow` **`Giao diện`** (hiển thị giá trị hiện tại `Tối` / `Sáng` / `Theo hệ thống`, bấm để chuyển vòng qua 3 chế độ) đặt ngay sau `Đổi mật khẩu` và trước `Đăng xuất` (giữ nguyên thứ tự 6 dòng cũ của `UIP-13`) |
| `frontend/__tests__/fe-theme-pro-compact.test.tsx` | Tạo mới | Unit + component test phủ đủ `FTHM-01`..`FTHM-12` |

### 2.2. Token thiết kế bắt buộc trong `theme.ts` (khớp `docs/ui-refs/pro-dark/README.md`)

- **Màu giữ tương thích test cũ (`fe-workout-heatmap.test.tsx`):**
  - `primary: '#1E5EFF'`, `badgeYellow: '#FFD84D'`, `flame: '#FF4D4F'` (có mặt trong cả `dark` và `light`).
- **Dark (Obsidian Pro — mặc định):**
  - `background: '#090C12'`, `surface: '#121722'`, `surfaceElevated: '#171E2E'`, `surfaceMuted: '#1A2130'`, `border: '#222A3A'`, `divider: '#222A3A'`, `primarySoft: '#162344'`, `text: '#F4F7FB'`, `textMuted: '#8B95A8'`, `mediaCanvas: '#FFFFFF'`, `accentSuccess: '#22C55E'`, `primaryGradient: ['#2B6BFF', '#1E5EFF']`, `heroGradient: ['#182442', '#121722']`, `orangeGradient: ['#2B2118', '#1A1614']`.
- **Light (Slate Clean):**
  - `background: '#F6F8FB'`, `surface: '#FFFFFF'`, `surfaceElevated: '#FFFFFF'`, `surfaceMuted: '#EEF2F7'`, `border: '#E2E8F0'`, `divider: '#E2E8F0'`, `primarySoft: '#EAF0FF'`, `text: '#0F172A'`, `textMuted: '#64748B'`, `mediaCanvas: '#FFFFFF'`, `accentSuccess: '#16A34A'`, `primaryGradient: ['#2B6BFF', '#1E5EFF']`, `heroGradient: ['#1D3B8B', '#142654']`, `orangeGradient: ['#C2410C', '#9A3412']`.
- **Thang chữ & kích thước gọn:**
  - `typography.display`: `fontSize: 21, lineHeight: 27` (không ép `textTransform: 'uppercase'`)
  - `typography.title`: `fontSize: 18, lineHeight: 24`
  - `typography.itemTitle`: `fontSize: 15, lineHeight: 20`
  - `typography.body`: `fontSize: 14, lineHeight: 20`
  - `typography.meta`: `fontSize: 12, lineHeight: 17`
  - `typography.label`: `fontSize: 11, lineHeight: 15`
  - `typography.button`: `fontSize: 15, lineHeight: 20`
  - `typography.number`: `fontSize: 30, lineHeight: 36`
  - `typography.numberXL`: `fontSize: 48, lineHeight: 54`
  - `sizes`: `{ touch: 44, button: 46, thumb: 64, thumbSmall: 48, tabIcon: 22 }`
  - `radius`: `{ card: 14, hero: 18, thumb: 12, icon: 10, pill: 999 }`
  - `spacing`: `{ xs: 4, sm: 6, md: 10, lg: 14, xl: 18, section: 24 }`

## 3. Ngoài phạm vi

- Không sửa cấu trúc dữ liệu màn chi tiết bài tập hay gallery 4 ảnh S3 (thuộc `fe-exercise-gallery-rich`).
- Không sửa màn Khám phá hay thẻ bài tập ở `screens/exercise-wiki/` (thuộc `fe-explore-pro-list`).
- Không sửa các file test cũ trong `frontend/__tests__/`.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/ui-refs/pro-dark/README.md` và 3 ảnh mẫu trong `docs/ui-refs/pro-dark/`
- `docs/guides/frontend-standards.md` (§5, §6, §10.7 quy tắc UI/UX mobile)
- `frontend/src/styles/theme.ts`, `frontend/src/services/api/session-storage.ts`

## 5. Test cases

Mỗi test phải bắt đầu tên bằng ID tương ứng (`it('FTHM-01 ...')`).

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FTHM-01 | `typography` trong `theme.ts` | Kiểm tra thang cỡ chữ gọn mới | `display.fontSize === 21`, `title.fontSize === 18`, `itemTitle.fontSize === 15`, `body.fontSize === 14`, `meta.fontSize === 12`, `label.fontSize === 11`, `button.fontSize === 15`, `number.fontSize === 30`, `numberXL.fontSize === 48` |
| FTHM-02 | `sizes`, `radius`, `spacing` trong `theme.ts` | Kiểm tra kích thước & khoảng cách gọn | `sizes.button === 46`, `sizes.thumb === 64`, `sizes.thumbSmall === 48`, `sizes.tabIcon === 22`, `sizes.touch === 44`; `radius.card === 14`, `radius.thumb === 12` |
| FTHM-03 | `palettes.dark` và `palettes.light` | Kiểm tra bảng màu chuyên nghiệp & tương thích `MuscleHeatmap` | Dark có `background: '#090C12'`, `surface: '#121722'`, `mediaCanvas: '#FFFFFF'`; Light có `background: '#F6F8FB'`, `surface: '#FFFFFF'`, `mediaCanvas: '#FFFFFF'`; cả hai giữ `primary: '#1E5EFF'`, `badgeYellow: '#FFD84D'`, `flame: '#FF4D4F'` |
| FTHM-04 | `useThemeMode` store | Mặc định khởi tạo & `setMode` / `cycleMode` | Mặc định `mode === 'dark'`; `cycleMode()` xoay vòng `'dark' → 'light' → 'system' → 'dark'`; `themeModeLabel` trả `'Tối'`, `'Sáng'`, `'Theo hệ thống'` |
| FTHM-05 | `useThemeMode.hydrate` | Lưu và khôi phục chế độ đã chọn từ storage (và bỏ qua giá trị rác) | Đọc lại đúng `'light'` / `'dark'` / `'system'` đã lưu; gặp giá trị không hợp lệ giữ nguyên mặc định `'dark'` không ném lỗi |
| FTHM-06 | `useTheme()` & `useIsDarkTheme()` | Đổi `useThemeMode` giữa `'dark'`, `'light'`, `'system'` (khi hệ thống sáng vs tối) | `'dark'` luôn trả `palettes.dark`; `'light'` luôn trả `palettes.light`; `'system'` theo `useColorScheme()` |
| FTHM-07 | `MediaThumb` | Render khi có `uri` (trên nền dark) và khi không có ảnh | Có `uri`: container dùng `backgroundColor: palettes.dark.mediaCanvas` (`#FFFFFF`) và `width: 64` mặc định; không có `uri`: vẫn hiện `accessibilityLabel="Chưa có ảnh"` |
| FTHM-08 | `DifficultyBolts` | Render với `rank = 1, 2, 3` và giá trị ngoài biên `0, 5` | Giữ đúng `accessibilityLabel="Độ khó {clamped}/3"` |
| FTHM-09 | `ListItem` | Render với `title`, `meta`, `difficultyRank`, `showArrow`, `subtitleExtra`, `onPress` | Hiển thị đủ nội dung, render `subtitleExtra`, bấm gọi `onPress` đúng 1 lần |
| FTHM-10 | `ProfileSettings` (chuyển giao diện) | Render `ProfileSettings` và bấm dòng `'Giao diện'` | Hiện dòng `'Giao diện'` với nhãn phụ `'Tối'`; bấm lần 1 đổi sang `'Sáng'`, bấm lần 2 đổi sang `'Theo hệ thống'` |
| FTHM-11 | `HeroCard` & `GradientButton` | Render với `title`, `stats`, `ctaLabel` | Không crash, `GradientButton` bấm gọi `onPress`, đủ `accessibilityRole="button"` và chiều cao `>= 44` |
| FTHM-12 | Tương thích ngược toàn app | Toàn bộ suite test cũ (`fe-workout-heatmap`, `fe-ui-polish-layout`, `fe-auth-profile`, `fe-exercise-wiki-*`) | Pass 100% không cần chỉnh sửa file test cũ |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

- Không viết mã màu cứng trong bất kỳ component nào (`standards` `[ui]` kiểm tra file `.tsx` sửa/thêm); mọi màu đều lấy từ `useTheme()`.
- Đảm bảo vùng chạm mọi nút `>= 44px` (`sizes.touch = 44`, `sizes.button = 46`).
- Không làm thay đổi chữ ký các export cũ của `frontend/src/styles/theme.ts` (`palettes`, `levelColors`, `fonts`, `typography`, `radius`, `spacing`, `sizes`, `opacity`, `useTheme`, kiểu `Palette`, `LevelCode`).
