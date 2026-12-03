---
module: fe-workout-cards-pro
branch: feat/add-fe-workout-cards-pro
commit_scope: fe-workout-cards-pro
owner: phuc
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE Thẻ Buổi tập, Giáo án & Lịch tuần Phong cách Chuyên nghiệp

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Nâng cấp giao diện các thẻ trên tab **Tập luyện** (`MyPlansSection`, `PlanTemplatesSection`, `TodayScheduleSection`, `WeekGoalSection`, `SectionCard`) và thanh **Lịch tuần (`WeekStrip`)** theo phong cách tối giản, chuyên nghiệp, mật độ thông tin rõ ràng như ảnh mẫu `docs/ui-refs/pro-dark/02-fitai-workouts.jpg` và `03-skulpt-overview.jpg`: thẻ nền `surface` có viền mảnh `border`, tiêu đề gọn kèm nút hành động viền mảnh bên phải, nhóm metadata thành các pill nhỏ gọn dễ quét, và chấm/vòng tròn lịch tuần sắc nét. Thuộc chức năng 2 (Workout Routine).

## 2. Phạm vi

Không thêm endpoint backend mới, không sửa file core (`targets.py`), không thêm thư viện ngoài, không thay đổi thứ tự section trên `HomeSections` (`UIP-11`).

### 2.1. File thêm / sửa trong `frontend/`

| File | Hành động | Mô tả |
|---|---|---|
| `frontend/src/screens/home/SectionCard.tsx` | Nâng cấp | Bổ sung viền mảnh `borderWidth: 1, borderColor: theme.border`, padding gọn (`spacing.md`), bo góc `radius.card` (`14`) nhất quán theo `docs/ui-refs/pro-dark/README.md` |
| `frontend/src/screens/home/PlanCardPro.tsx` | Tạo mới | Thẻ giáo án/mẫu gọn kiểu `02-fitai-workouts.jpg`: hàng đầu gồm tiêu đề (15px đậm) + nút hành động gọn bên phải (viền mảnh `theme.primary`, nền `theme.primarySoft` với icon + chữ như `"Mở"` / `"Dùng giáo án"`), hàng dưới gồm các pill metadata gọn (số ngày/tuần, độ khó, trạng thái/mục tiêu) |
| `frontend/src/screens/home/MyPlansSection.tsx` | Nâng cấp | Dùng `PlanCardPro` cho danh sách giáo án cá nhân với mật độ gọn, vẫn giữ nguyên quyền, trạng thái rỗng/lỗi, badge `'Nháp'`, và điều hướng `/workout/plans/{id}` |
| `frontend/src/screens/home/PlanTemplatesSection.tsx` | Nâng cấp | Nâng cấp thẻ giáo án mẫu gọn theo `02-fitai-workouts.jpg` (viền mảnh, độ khó gọn, metadata pill rõ ràng), giữ nguyên nút dùng giáo án, thông báo lỗi 422/403/mạng (`FEWO-08`) và điều hướng |
| `frontend/src/screens/home/TodayScheduleSection.tsx` | Nâng cấp | Thẻ buổi tập hôm nay gọn và tương phản cao theo `03-skulpt-overview.jpg`, giữ nguyên đúng 1 nút `"Xem buổi tập"` (`FEWO-06`) và mọi trạng thái rỗng/lỗi |
| `frontend/src/components/common/WeekStrip.tsx` | Nâng cấp | Thanh lịch 7 ngày gọn sắc nét theo `03-skulpt-overview.jpg`: ô tròn gọn `32px`, ngày đã tập tô `theme.primary` nổi bật, hôm nay có viền nhấn `theme.primary`, giữ nguyên toàn bộ props, `accessibilityLabel` và hành vi test `components.test.tsx` + `FEWO-06` |
| `frontend/__tests__/fe-workout-cards-pro.test.tsx` | Tạo mới | Unit + component test phủ toàn bộ `FWCP-01`..`FWCP-10` |

### 2.2. Quy tắc thiết kế & Tương thích ngược bắt buộc

- **Thứ tự section trang chủ KHÔNG ĐƯỢC ĐỔI (`UIP-11`, `FEWO-05`):**
  1. `InProgressCard`
  2. `AiTrainerEntryCard`
  3. `Mục tiêu tuần` (`WeekGoalSection`)
  4. `Hôm nay` (`TodayScheduleSection`)
  5. `Giáo án của tôi` (`MyPlansSection`)
  6. `Giáo án mẫu` (`PlanTemplatesSection`, chỉ khi có `plan_template:read`)
  7. `Trạng thái phục hồi` (`RecoveryStatusSection`)
- **Nút & nhãn phải giữ nguyên cho test cũ:**
  - `TodayScheduleSection`: giữ chính xác nhãn nút `'Xem buổi tập'` (chỉ 1 nút).
  - `PlanTemplatesSection`: giữ nguyên hành vi clone/dùng giáo án mẫu và hiển thị lỗi 422/403/mạng ngay trong mục `'Giáo án mẫu'`.
  - `MyPlansSection`: giữ badge `'Nháp'` khi `plan.status === 'draft'`, giữ thông báo rỗng `'Bạn chưa có giáo án'`.
  - `WeekStrip`: giữ nguyên kiểu `DayItem`, các hàm `startOfWeek`, `buildWeek` và nhãn trợ năng ngày đã tập/chưa tập.
- **Không dùng màu viết cứng, không dùng `Touchable*`, không dùng emoji, không `ScrollView` + `.map()`** (`frontend-standards.md` §10.7).

## 3. Ngoài phạm vi

- Không thêm nút `"Tạo bằng AI"`, `"Dùng thử miễn phí"`, hay tab phụ `"Khám phá"` trùng lặp ở màn Tập luyện.
- Không sửa `HomeSections.tsx`, `backend/`, `ai-services/`, `shared/`, hay các file core.
- Không sửa các file test cũ trong `frontend/__tests__/`.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/ui-refs/pro-dark/README.md`, `02-fitai-workouts.jpg`, `03-skulpt-overview.jpg`
- `docs/guides/frontend-standards.md` (§5, §6, §10.7)
- `frontend/src/screens/home/{SectionCard,MyPlansSection,PlanTemplatesSection,TodayScheduleSection,WeekGoalSection}.tsx`
- `frontend/src/components/common/WeekStrip.tsx`, `frontend/__tests__/fe-workout-home.test.tsx`

## 5. Test cases

Mỗi test phải bắt đầu tên bằng ID tương ứng (`it('FWCP-01 ...')`).

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FWCP-01 | `SectionCard` | Render với children bên trong | Dùng nền `theme.surface`, viền `theme.border`, bo góc `radius.card` (`14`) và render đủ children |
| FWCP-02 | `PlanCardPro` | Render với `title`, `pills: ['4 ngày/tuần', 'Tăng cơ']`, `badge: 'Nháp'`, `actionLabel: 'Mở'`, `onPress` | Hiển thị tiêu đề, badge `'Nháp'`, đủ các pill và bấm thẻ/nút gọi `onPress` đúng 1 lần |
| FWCP-03 | `PlanCardPro` (loading/disabled) | `loading: true` hoặc `disabled: true` | Không gọi `onPress` khi bấm và đánh dấu `accessibilityState.disabled === true` |
| FWCP-04 | `MyPlansSection` | Danh sách gồm 1 giáo án `active` và 1 giáo án `draft` | Render 2 thẻ `PlanCardPro`, hiện `'Nháp'` cho bản nháp, bấm mở đúng `/workout/plans/{id}` |
| FWCP-05 | `MyPlansSection` (rỗng) | Danh sách giáo án rỗng | Hiện đúng `'Bạn chưa có giáo án'` |
| FWCP-06 | `PlanTemplatesSection` | Danh sách 2 giáo án mẫu có độ khó và mục tiêu | Render thẻ gọn có độ khó (`DifficultyBolts`), metadata pill và bấm nút dùng giáo án gọi API đúng |
| FWCP-07 | `TodayScheduleSection` | Có lịch tập hôm nay | Hiện tiêu đề buổi tập gọn và đúng 1 nút `'Xem buổi tập'`, bấm điều hướng đúng |
| FWCP-08 | `WeekStrip` | Tuần có 2 ngày đã hoàn thành (`done: true`) và 1 ngày `isToday: true` | Render đủ 7 ngày (T2–CN), giữ đúng nhãn trợ năng ngày đã tập & hôm nay |
| FWCP-09 | `HomeScreen` tổng thể | Render đủ 5 mục chính với user đầy đủ quyền | Giữ nguyên thứ tự `Mục tiêu tuần → Hôm nay → Giáo án của tôi → Giáo án mẫu → Trạng thái phục hồi` |
| FWCP-10 | Tương thích ngược | Toàn bộ suite `fe-workout-home`, `fe-ui-polish-layout`, `fe-ui-polish-retry`, `fe-dashboard-report`, `components` cũ | Pass 100% không cần chỉnh sửa file test cũ |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

- `PlanCardPro` thiết kế tái sử dụng chung cho cả `MyPlansSection` và `PlanTemplatesSection` (giữ mỗi file `<= 150` dòng, hàm `<= 40` dòng).
- Vùng chạm nút hành động trên thẻ luôn `>= 44px` (`sizes.touch`) để đạt chuẩn trợ năng mobile.
