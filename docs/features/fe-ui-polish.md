---
module: fe-ui-polish
branch: feat/polish-frontend-ui
commit_scope: fe-ui-polish
owner: member3
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: yes
allow_new_dependencies: no
---

# Module: FE UI polish – rà các màn đã có theo §10 và ảnh mẫu

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Các module frontend `fe-auth`, `fe-workout`, `fe-exercise-wiki`, `fe-dashboard`, `fe-progress-gallery`, `fe-equipment-scanner`, `fe-ai-trainer`, `fe-video-analysis` được làm trước khi có `docs/guides/frontend-standards.md` §10 (quy tắc UI/UX). Module này rà lại **toàn bộ** `frontend/src` để:

- sửa mọi lỗi UI/UX theo §10 (trợ năng, vùng chạm, trạng thái, bàn phím, danh sách, ảnh, màu);
- đưa thứ tự các khối của các tab về đúng bản đồ màn hình §8.3 và ảnh mẫu `docs/ui-refs/home-workout/`;
- khoá kết quả bằng test để module sau không làm hỏng lại.

Module **không** thêm chức năng, không đổi API gọi tới, không đổi dữ liệu hiển thị. Không thuộc chức năng đánh số nào của đề tài (`feature = null`).

## 2. Phạm vi

| Khu vực | File | Việc |
|---|---|---|
| Component chung | `src/components/common/*.tsx` | Nhãn trợ năng, `accessibilityRole`, `accessibilityState`, `hitSlop`, phản hồi khi nhấn, bỏ màu viết cứng |
| Tab Tập luyện, giáo án, buổi tập | `src/screens/home/`, `src/screens/workout/` | Như trên; thứ tự khối trang chủ theo §8.3; nút icon của đồng hồ nghỉ và màn tập có nhãn |
| Tab Khám phá, chi tiết bài tập, quét thiết bị | `src/screens/exercise-wiki/`, `src/screens/equipment-scanner/` (nếu có) | Danh sách bài tập dùng `FlatList`; chip lọc có `selected`; nút back/menu trên `DetailSheet` có nhãn |
| Tab Báo cáo, nhật ký ảnh | `src/screens/dashboard/`, `src/screens/progress-gallery/` (nếu có) | Thứ tự khối theo §8.3; trạng thái phục hồi có chữ đi kèm màu; ô nhập cân nặng đúng bàn phím |
| Tab Cá nhân, đăng nhập, đăng ký | `src/screens/profile/`, `src/screens/auth/` | Ô nhập có nhãn và đúng bàn phím; nút gửi bị khoá khi đang gửi; đăng xuất mọi thiết bị có xác nhận |
| Màn AI, video (nếu đã có) | `src/screens/ai-trainer/`, `src/screens/video-analysis/` | Như trên |
| Token | `src/styles/theme.ts` | **Chỉ thêm** token còn thiếu (ví dụ màu chữ trên nhãn `tagPeach`), KHÔNG đổi giá trị token đang có |
| Test quy tắc | `src/__tests__/ui-rules.test.ts` (mới) | Quét mã nguồn theo §10.7, dùng cho UIP-01 đến UIP-03 |

- Không gọi endpoint mới. Endpoint đang dùng giữ nguyên (doc 05 §6.3, `frontend-standards.md` §3).
- Bỏ qua `src/screens/dev/` và `src/app/dev/` (màn trưng bày component, không phát hành) trong UIP-01 đến UIP-03.

## 3. Ngoài phạm vi

- Thêm màn hình hay chức năng mới; đổi luồng điều hướng; đổi số lượng tab.
- Đổi giá trị màu, font, bo góc của §8.1; đổi phong cách theo gợi ý của công cụ ui-ux-pro-max.
- Thêm thư viện (`allow_new_dependencies: no`).
- `src/app/_layout.tsx`, `src/app/(tabs)/_layout.tsx`, `src/services/api/`, cấu hình jest/eslint/tsconfig/app.config: KHÔNG sửa dù `allow_core_changes: yes` (chỉ `theme.ts` được thêm token).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/frontend-standards.md` **toàn bộ**, trọng tâm §4, §8 và §10 (§10.7 là luật máy quét, §10.8 là checklist).
- `docs/ui-refs/home-workout/README.md` và **mở bằng Read** các ảnh 01–13 tương ứng với màn đang sửa; so thứ tự khối, component §8.2 và token §8.1 với JSX.
- `scripts/agent-flow/check_frontend.py` hàm `ui_warnings`: test UIP-01 đến UIP-03 dùng cùng luật này.
- Các spec FE đã chạy (`docs/features/fe-*.md`) để biết màn nào thuộc module nào và test cũ nào phải giữ.

## 5. Test cases

Mỗi dòng có ít nhất một test jest có ID ở đầu tên (`it('UIP-01 …')`). Test cũ của các module trước PHẢI vẫn pass; chỉ được sửa test cũ khi test đó tìm phần tử theo cách mà §10 thay đổi (ví dụ đổi `getByText` sang `getByRole`), và phải ghi lý do trong journal.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| UIP-01 | `src/**/*.tsx` (trừ `styles/theme.ts`, `screens/dev/`, `app/dev/`, file test) | Quét chuỗi `'#…'` / `"#…"` dạng mã màu hex | Không còn mã màu hex nào; mọi màu lấy từ `useTheme()`/token |
| UIP-02 | `src/**/*.tsx` (cùng phạm vi UIP-01) | Quét `TouchableOpacity`, `TouchableHighlight`, `TouchableWithoutFeedback`, `import { … Image … } from 'react-native'`, emoji | Không còn trường hợp nào |
| UIP-03 | `src/**/*.tsx` (cùng phạm vi UIP-01) | Quét mọi `<Pressable …>` và `<TextInput …>` theo luật §10.7 (không có `{...props}`) | `<Pressable>` không có `<Text>`/`<AppText>` bên trong thì có `accessibilityLabel`; `<Pressable>` có chữ thì có `accessibilityLabel` hoặc `accessibilityRole`; `<TextInput>` có `accessibilityLabel` |
| UIP-04 | Màn danh sách bài tập (Khám phá), lịch sử buổi tập, lưới nhật ký ảnh (nếu có) | Render với API giả trả 2 trang | Danh sách là `FlatList`; cuộn tới cuối (`onEndReached`) gọi trang tiếp theo bằng `next_cursor` |
| UIP-05 | Nút chỉ có icon: back và menu trên `DetailSheet`, nút sửa ở `AccountHeader`, "+20s" và "Bỏ qua" của `FullscreenTimer`, nút xoá trong ô tìm kiếm | Render màn chứa nút | Tìm được bằng `getByLabelText` với nhãn tiếng Việt ("Quay lại", "Tuỳ chọn", "Sửa hồ sơ", "Thêm 20 giây", "Bỏ qua nghỉ", "Xoá nội dung tìm kiếm" hoặc nhãn tương đương có nghĩa) |
| UIP-06 | `Chip`, `LevelChip`, `FilterTile`, chip nhóm cơ ở Khám phá | Bấm chọn rồi bấm lại | `accessibilityState.selected` lần lượt `true` rồi `false`; có `accessibilityRole` |
| UIP-07 | Nút gửi ở Đăng nhập, Đăng ký, Đổi mật khẩu, Ghi cân nặng, Lưu hiệp | API giả chưa trả về (promise treo) | Nút có `accessibilityState.disabled = true`; bấm lần hai không gọi API thêm lần nào |
| UIP-08 | Ô nhập email, mật khẩu, cân nặng, số rep, mức tạ | Render form | email: `keyboardType="email-address"`, `autoCapitalize="none"`, `autoComplete`/`textContentType` email; mật khẩu: `secureTextEntry` và `textContentType` mật khẩu; cân nặng, mức tạ: `decimal-pad`; số rep: `number-pad`; màn form bọc trong `KeyboardAvoidingView` |
| UIP-09 | "Đăng xuất khỏi mọi thiết bị" ở màn Thiết bị đăng nhập | Bấm nút | Hiện hộp xác nhận (`Alert.alert` được gọi, có nút huỷ); chỉ gọi API sau khi chọn xác nhận; chọn huỷ thì không gọi |
| UIP-10 | Trạng thái phục hồi (trang chủ, Báo cáo) và nhãn cấp độ | Render với dữ liệu có đủ ba trạng thái phục hồi | Mỗi trạng thái có chữ đi kèm màu (ví dụ "Đã hồi phục", "Đang hồi phục", "Cần nghỉ"); cấp độ hiện chữ "Người mới"/"Trung bình"/"Nâng cao" |
| UIP-11 | Tab Tập luyện (trang chủ) | Render với API giả đủ dữ liệu | Các khối xuất hiện đúng thứ tự §8.3: thanh tìm kiếm → "Mục tiêu tuần" → "Hôm nay" → "Giáo án mẫu" → "Trạng thái phục hồi" → "Cơ thể tập trung" → banner "Tạo giáo án" (so vị trí theo thứ tự trong cây render) |
| UIP-12 | Tab Báo cáo | Render với API giả đủ dữ liệu | Thứ tự §8.3: `StatCard` → "Lịch sử" → "Cân nặng" → BMI → "Phục hồi" → "Xuất báo cáo tuần"; không có chữ "kcal" |
| UIP-13 | Tab Cá nhân | Render | Thẻ tài khoản rồi các dòng theo thứ tự: Hồ sơ, Mục tiêu, Đơn vị đo, Thiết bị đăng nhập, Đổi mật khẩu, Đăng xuất; mỗi dòng có `accessibilityRole="button"` |
| UIP-14 | Mọi màn gọi API của 4 tab | API giả trả lỗi rồi thử lại | Hiện `ErrorState` có nút "Thử lại" (tìm bằng `getByRole('button', { name: 'Thử lại' })`); bấm thì gọi lại API |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

- Được sửa component chung trong `src/components/common/` (ngoại lệ của `frontend-standards.md` §2 cho module này), giữ nguyên props đang dùng; props mới phải tuỳ chọn để không phá màn khác.
- `allow_core_changes: yes` CHỈ để thêm token vào `src/styles/theme.ts` (thêm cho cả chế độ sáng và tối). File core khác vẫn cấm như mục 3.
- Thứ tự ưu tiên khi xung đột: ảnh mẫu và §8 > §10 > thói quen của module cũ. Không đổi màu, font, bo góc.
- Màn hay khối chưa tồn tại (ví dụ `progress-gallery`, `ai-trainer` chưa merge) thì test tương ứng chỉ áp cho phần đã có; ghi rõ trong journal phần nào bỏ qua vì chưa tồn tại, KHÔNG dựng màn mới để cho test pass.
- Mọi cảnh báo `[ui]` của cổng `standards` trên file đã sửa PHẢI hết, hoặc ghi lý do trong mục "Cảnh báo UI/UX" của `REPORT.md`.
