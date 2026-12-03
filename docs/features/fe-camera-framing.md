---
module: fe-camera-framing
branch: feat/add-fe-camera-framing
commit_scope: fe-camera-framing
owner: member2
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: FE Camera Framing & Angle Guidance

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Nâng cấp giai đoạn căn chỉnh khung hình (`aligning`) của màn AI Trainer (`fe-ai-trainer`) để phát hiện sớm người tập đứng sai góc quay (chính diện thay vì quay ngang cho bài `view: "side"`, hoặc ngược lại), bị cắt khớp ở sát mép khung hình, thiếu ánh sáng / bị che khớp, và hiển thị hướng dẫn tiếng Việt cụ thể để người tập điều chỉnh trước khi đếm ngược bắt đầu. Thuộc chức năng 5 (Chỉnh tư thế luyện tập).

## 2. Phạm vi

Không thêm route API mới, không thêm thư viện mới, không sửa `shared/constants/pose-rules.json`.

### 2.1. File thêm / sửa trong `frontend/`

| File | Hành động | Mô tả |
|---|---|---|
| `frontend/src/screens/ai-trainer/framing.ts` | Tạo mới | Kiểu `FramingIssue`, `FramingEvaluation`, hàm thuần `evaluateFraming(rule, pxLandmarks, size, minVisibility)` và bảng thông điệp hướng dẫn tiếng Việt `FRAMING_GUIDANCE` |
| `frontend/src/screens/ai-trainer/alignment.ts` | Mở rộng | Giữ nguyên chữ ký `isBodyInFrame` và `nextAlignment`; mở rộng `AlignmentState` thêm field tuỳ chọn `framing_issue?: FramingIssue \| null` (hoặc hàm `nextAlignmentWithFraming`) để tương thích 100% test cũ |
| `frontend/src/screens/ai-trainer/trainer-engine.ts` | Mở rộng | Dùng `evaluateFraming` trong giai đoạn `aligning` để quyết định `isReady` và gắn `framing_issue` vào `AlignmentState` |
| `frontend/src/screens/ai-trainer/AligningOverlay.tsx` | Mở rộng | Hiển thị hướng dẫn cụ thể theo `alignment.framing_issue` (có nhãn trợ năng, tuân thủ `frontend-standards.md` §10) |
| `frontend/__tests__/fe-camera-framing.test.tsx` | Tạo mới | Unit test logic `framing.ts` + component test `AligningOverlay` & `createTrainerEngine` phủ `FCAF-01`..`FCAF-12` |

### 2.2. Quy tắc phát hiện khung hình trong `evaluateFraming`

Kiểm tra theo thứ tự ưu tiên từ trên xuống, dừng ở lỗi đầu tiên gặp:

1. **`no_person`**: `pxLandmarks.length === 0`.
2. **`low_visibility`**: `isBodyInFrame(rule, pxLandmarks, minVisibility) === false` (thiếu khớp cần đo của `rule.rep.joint` hoặc một trong `rule.checks`).
3. **`body_clipped`**: bất kỳ khớp nào đang dùng (thuộc `rule.rep.joint` hoặc `rule.checks` trên bên được chọn) có toạ độ pixel sát biên khung hình: `x < width * 0.03` hoặc `x > width * 0.97` hoặc `y < height * 0.03` hoặc `y > height * 0.97`.
4. **`wrong_angle`**: chỉ kiểm khi CẢ 2 vai (`left`/`right` shoulder) và ít nhất 1 cặp vai-hông cùng bên đều có `visibility >= minVisibility` và `torsoHeight > 0`:
   - `shoulderSpan = dist(leftShoulder, rightShoulder)` (khoảng cách thật trên ảnh, pixel)
   - `torsoHeight = dist(shoulder, hip)` cùng bên (trung bình 2 bên nếu cả 2 hông thấy rõ, hoặc bên thấy rõ; bỏ bên có vai trùng hông, độ dài 0)
   - `ratio = shoulderSpan / torsoHeight`
   - Sửa ngày 03/12/2026: trước đây đo `shoulderSpan` theo hiệu toạ độ `x` và `torsoHeight` theo hiệu toạ độ `y`, ngầm giả định người đứng thẳng. Bài cúi người (chèo tạ, deadlift) và nằm (chống đẩy, plank) vì thế bị báo `wrong_angle` sai và không qua được bước căn khung. Đo bằng khoảng cách thật cho tỉ lệ không đổi khi thân xoay trong mặt phẳng ảnh; với người đứng thẳng, kết quả không đổi so với cách cũ.
   - Nếu `rule.view === 'side'` và `ratio > 0.55` → `wrong_angle` (người tập đang quay chính diện thay vì quay ngang).
   - Nếu `rule.view === 'front'` và `ratio < 0.25` → `wrong_angle` (người tập đang quay ngang thay vì chính diện).
   - Nếu chỉ thấy 1 bên vai (như fixture quay ngang chuẩn chỉ có khớp trái visible) → **KHÔNG** báo `wrong_angle` (coi là hợp lệ).
5. **`ok`**: đạt đủ mọi điều kiện → `is_ready: true`, `issue: null`.

### 2.3. Chuỗi hướng dẫn tiếng Việt (`FRAMING_GUIDANCE`) & tương thích ngược

- Để giữ 100% tương thích với các test `AITR-12` và `AITR-13` trong `frontend/__tests__/fe-ai-trainer-tracking.test.tsx`:
  - Khi `framing_issue` là `'no_person'` hoặc `'low_visibility'` hoặc `null`/`undefined` (và chưa ready): dòng hướng dẫn chính PHẢI giữ nguyên chuỗi **`Lùi lại để toàn thân lọt vào khung hình`**.
  - Khi `framing_issue === 'body_clipped'`: hiển thị **`Lùi lại một bước để không bị cắt người ở mép khung hình`**.
  - Khi `framing_issue === 'wrong_angle'` và `rule.view === 'side'`: hiển thị **`Hãy quay ngang người so với camera`**.
  - Khi `framing_issue === 'wrong_angle'` và `rule.view === 'front'`: hiển thị **`Hãy quay thẳng mặt về phía camera`**.
  - Khi `is_ready === true` (`ready_since_ms !== null` và đang đếm ngược): giữ nguyên chuỗi **`Đã thấy toàn thân`**.

### 2.4. Phản hồi khi chưa sẵn sàng (bổ sung ngày 03/12/2026, sửa lỗi "không thấy phản ứng gì" khi thử trên máy thật)

Câu chính ở §2.3 giữ nguyên. Thêm phần sau để người tập biết AI có đang chạy hay không:

- **Dòng phụ** (`FRAMING_DETAIL`, `framingDetail`) nằm dưới câu chính, chỉ hiện khi chưa sẵn sàng:
  - `no_person`: **`Chưa thấy người trong khung hình`**;
  - `low_visibility`: **`Đã thấy người nhưng chưa rõ các khớp bài tập cần: đứng đúng góc quay, đủ sáng`**;
  - `body_clipped`, `wrong_angle`, `null` và đang đếm ngược: không có dòng phụ.
- **Khung xương ở bước căn khung:**
  - `useTrainerFlow` lưu `preview = { px, width, height }` của khung mới nhất;
  - `AligningOverlay` vẽ `SkeletonOverlay` (không có đoạn lỗi) ngay khi `px` không rỗng, trước cả lúc đủ điều kiện đếm ngược.
- **MediaPipe không trả khung:**
  - vào căn khung quá `NO_FRAME_TIMEOUT_MS` (5000 ms, `constants.ts`) mà chưa nhận khung nào (`hasFrame = false`) thì `isPoseStalled = true`;
  - dòng phụ đổi thành **`AI chưa nhận được hình ảnh từ camera`** kèm nút "Thử lại" (`restartAligning`);
  - mỗi lần vào lại căn khung, thời gian chờ đếm lại từ đầu (`alignEpoch`);
  - khung không có người vẫn tính là đã nhận khung.

## 3. Ngoài phạm vi

- Không sửa `shared/constants/pose-rules.json` hay `ai-services/`.
- Không sửa `PoseCamera.tsx` hay các file test cũ trong `frontend/__tests__/`.
- Không thêm âm thanh / TTS hay thư viện ngoài.
- Không thêm cảnh báo chặn việc đếm rep khi đang ở giai đoạn `tracking` (framing check chỉ chạy ở giai đoạn `aligning` để tránh làm gián đoạn hiệp tập).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/frontend-standards.md` (§5, §6, §10.7 quy tắc UI/UX mobile)
- `docs/features/fe-ai-trainer.md` (§2.2 "Giai đoạn aligning", §2.3)
- `frontend/src/screens/ai-trainer/alignment.ts`, `AligningOverlay.tsx`, `trainer-engine.ts`

## 5. Test cases

Mỗi test phải bắt đầu tên bằng ID tương ứng (`it('FCAF-01 ...')`).

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| FCAF-01 | `evaluateFraming` | `pxLandmarks = []` | `is_ready: false`, `issue: 'no_person'` |
| FCAF-02 | `evaluateFraming` | Thiếu khớp vai hoặc độ tin cậy `< minVisibility` | `is_ready: false`, `issue: 'low_visibility'` |
| FCAF-03 | `evaluateFraming` | Đủ khớp nhưng cổ chân nằm sát biên dưới (`y = 0.99 * height`) hoặc trái (`x = 0.01 * width`) | `is_ready: false`, `issue: 'body_clipped'` |
| FCAF-04 | `evaluateFraming` | Bài `view: 'side'`, cả 2 vai và hông đều rõ, `shoulderSpan / torsoHeight = 0.75` (> `0.55`) | `is_ready: false`, `issue: 'wrong_angle'` |
| FCAF-05 | `evaluateFraming` | Bài `view: 'side'`, chỉ một bên khớp visible (như fixture `sq`) hoặc `ratio = 0.20` | `is_ready: true`, `issue: null` |
| FCAF-06 | `evaluateFraming` | Bài `view: 'front'`, `ratio = 0.15` (< `0.25`) vs `ratio = 0.65` | `ratio = 0.15` trả `wrong_angle`; `ratio = 0.65` trả `is_ready: true`, `issue: null` |
| FCAF-07 | `evaluateFraming` | Khớp nằm đúng biên an toàn (`x = 0.05 * width`, `y = 0.95 * height`) và góc đúng | `is_ready: true`, `issue: null` |
| FCAF-08 | `createTrainerEngine` | Đang đếm ngược 2 giây thì người tập xoay chính diện (`wrong_angle`) | Đếm ngược reset (`ready_since_ms: null`), `alignment.framing_issue === 'wrong_angle'`, chưa sang `tracking` |
| FCAF-09 | `createTrainerEngine` | Sau khi người tập quay lại đúng góc ngang đủ 3 giây | Chuyển sang `stage: 'tracking'` đúng mốc 3 giây |
| FCAF-10 | `AligningOverlay` | Render với `framing_issue: 'wrong_angle'` (cho `view: 'side'` và `view: 'front'`) | Hiện đúng chuỗi `'Hãy quay ngang người so với camera'` và `'Hãy quay thẳng mặt về phía camera'` |
| FCAF-11 | `AligningOverlay` | Render với `framing_issue: 'body_clipped'` và `framing_issue: 'no_person'` | Hiện `'Lùi lại một bước để không bị cắt người ở mép khung hình'` cho `body_clipped` và giữ nguyên `'Lùi lại để toàn thân lọt vào khung hình'` cho `no_person` |
| FCAF-13 | `AligningOverlay` | `preview` có landmark; `preview = null`; `px = []` | Có landmark thì vẽ khung xương (`testID="pose-skeleton"`), hai trường hợp còn lại không vẽ |
| FCAF-14 | `framingDetail`, `AligningOverlay` | `no_person`, `low_visibility`, `body_clipped`, `wrong_angle`, `null`, đang đếm ngược | Đúng dòng phụ §2.4; câu chính §2.3 giữ nguyên; đang đếm ngược không có dòng phụ |
| FCAF-15 | `AligningOverlay` | `isStalled = true` | Hiện `AI chưa nhận được hình ảnh từ camera`; nút "Thử lại" gọi `onRetry` |
| FCAF-17 | `evaluateFraming` | Bài `view: 'side'`, thân nằm ngang nhìn nghiêng (chống đẩy, plank): hiệu `y` vai–hông 0,01, độ dài thân thật ≈ 0,35 | Không trả `wrong_angle` |
| FCAF-18 | `evaluateFraming` | Bài `view: 'side'`, cúi người ~68° (chèo tạ, deadlift): hiệu `y` 0,10, độ dài thân thật ≈ 0,27, vai 0,08 | Không trả `wrong_angle` |
| FCAF-19 | `evaluateFraming` | Tư thế chính diện (vai 0,15, thân 0,2) ở dạng đứng và xoay 90° (nằm) | Bài `side`: cả hai trả `wrong_angle`; bài `front`: cả hai không trả `wrong_angle` |
| FCAF-16 | `useTrainerFlow` | Không có khung trong `NO_FRAME_TIMEOUT_MS`; rồi có khung; rồi `restartAligning` | `isPoseStalled` bật đúng mốc, tắt khi có khung (kể cả khung không người), `preview` được lưu; vào lại căn khung thì đếm lại từ đầu |
| FCAF-12 | Tương thích ngược | Toàn bộ bộ test `fe-ai-trainer-logic.test.ts` và `fe-ai-trainer-tracking.test.tsx` cũ | Pass 100% không cần chỉnh sửa test cũ |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

- Không dùng màu viết cứng hay emoji trong `AligningOverlay.tsx` (dùng token trong `theme.ts` theo `frontend-standards.md` §10.7).
- Giữ chữ ký `nextAlignment(prev, isReady, t_ms)` và `isBodyInFrame(rule, pxLandmarks, minVisibility)` không đổi để test `AITR-01`, `AITR-02` giữ nguyên kết quả.
- `torsoHeight === 0` (vai trùng hông ở mọi bên thấy rõ) bỏ qua kiểm tra `wrong_angle` (không chia cho 0, không ra `NaN`/`Infinity`). Vai và hông chỉ trùng toạ độ `y` là thân nằm ngang, không phải độ dài 0 (sửa ngày 03/12/2026, xem §2.2 ý 4).
