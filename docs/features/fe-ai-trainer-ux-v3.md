---
module: fe-ai-trainer-ux-v3
branch: feat/add-ai-trainer-ux-v3
commit_scope: fe-ai-trainer-ux-v3
owner: member2
target: frontend
gates: spec, protected, clean, tsc, eslint, jest, tc, coverage, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: yes
---

# Module: FE trải nghiệm AI chỉnh tư thế v3 (giọng nói, một lời nhắc mỗi lúc, căn khung bền, plank, "Vì sao?")

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Cải thiện trải nghiệm màn camera AI (chức năng 5 phương án 1A, chức năng 6) theo đúng mô tả dự án và kết quả đánh giá heuristic:
- **cảnh báo bằng âm thanh**: lời nhắc tiếng Việt bằng giọng đọc (TTS), đọc số rep, đếm ngược, có nút tắt tiếng. Mô tả dự án yêu cầu "cảnh
  báo bằng âm thanh" và "tiếng bíp/rung" khi đếm rep;
- **mỗi lúc chỉ một lời nhắc**, ưu tiên theo độ nghiêm trọng, banner có thời gian hiển thị tối thiểu, lời nói có thời gian chờ;
- **giữ màn hình sáng** khi đang tập;
- **căn khung không còn giòn**: một khung lỗi thoáng qua không làm đếm ngược chạy lại từ đầu;
- **plank**: có đồng hồ giữ và lưu được hiệp theo thời gian;
- **tổng kết có "Cách sửa" và nút "Vì sao?"**, giải thích góc đo, ngưỡng, nguồn tài liệu và mức bằng chứng.

## 2. Phạm vi

Thư viện mới: `expo-speech` và `expo-keep-awake` (đều là thư viện native). Cài bằng `npx expo install expo-speech expo-keep-awake` để lấy
bản khớp Expo SDK 58. Cùng module **tăng `version` trong `frontend/app.json` từ `0.2.0` lên `0.3.0`**: đổi thư viện native thì
`runtimeVersion` (bằng `version`) phải đổi, để OTA không đẩy code mới xuống APK cũ thiếu thư viện. Merge vào `main` sẽ tự build APK
0.3.0. Task đánh dấu **[LÕI]** là bắt buộc; **[CẮT ĐƯỢC]** làm khi còn thời gian.

### 2.1. File thêm / sửa trong `frontend/`

| File | Hành động | Mô tả |
|---|---|---|
| `package.json`, `package-lock.json` | Sửa | Thêm `expo-speech`, `expo-keep-awake` bằng `npx expo install` |
| `app.json` | Sửa | `expo.version`: `0.2.0` → `0.3.0` (không đổi gì khác) |
| `src/screens/ai-trainer/feedback/speech.ts`, `keep-awake.ts` | Tạo | Adapter nạp lười thư viện native (§2.2) |
| `src/screens/ai-trainer/feedback/cue-scheduler.ts` | Tạo | Bộ lập lịch lời nhắc, hàm thuần theo `t_ms` (§2.3) |
| `src/screens/ai-trainer/feedback/useTrainerFeedback.ts`, `useMutePreference.ts` | Tạo | Hook nối scheduler với UI, TTS, rung, tắt tiếng |
| `src/screens/ai-trainer/HoldTimer.tsx` | Tạo | Đồng hồ "Giữ m:ss" cho plank (§2.5) |
| `src/screens/ai-trainer/WhyPanel.tsx`, `why-format.ts` | Tạo | Tấm "Vì sao?" (§2.6) |
| `src/screens/ai-trainer/useTrainerFlow.ts` | Sửa | Tách phần phản hồi sang hook mới (file đang dài lên khi thêm tính năng) |
| `src/screens/ai-trainer/trainer-engine.ts`, `alignment.ts` | Sửa | Căn khung dung sai (§2.4) |
| `src/screens/ai-trainer/LiveView.tsx`, `TrackingOverlay.tsx`, `ViolationBanner.tsx` | Sửa | Nút tắt tiếng, banner một lời nhắc, đồng hồ giữ |
| `src/screens/ai-trainer/AiSummary.tsx`, `MistakeList.tsx`, `SaveSetPanel.tsx`, `requests.ts`, `constants.ts` | Sửa | Tổng kết, "Cách sửa", lưu hiệp plank |
| `src/hooks/ai-trainer/useSaveAiSet.ts`, `src/types/ai-trainer.ts` | Sửa | Nhánh lưu hiệp isometric; `CreateAiSetRequest` thành union |
| `__tests__/fe-ai-trainer-ux-v3*.test.ts(x)` | Tạo | Test `AIUX-01`..`AIUX-13` |

### 2.2. Adapter thư viện native (task 1, [LÕI])

- `speech.ts` và `keep-awake.ts` nạp `expo-speech`/`expo-keep-awake` bằng `require` **bên trong hàm**, bọc try/catch. Nạp lỗi (web, test,
  APK cũ) thì trả bản no-op và báo `isAvailable = false`. Không cần thêm mock toàn cục vào `jest.setup.ts` (file core).
- `speak(text, { language: 'vi-VN' })`; kiểm tra có giọng `vi-VN` không (`getAvailableVoicesAsync`). Không có thì báo một lần bằng thông
  điệp tiếng Việt và vẫn rung như cũ.
- Nút tắt tiếng ở thanh trên: icon kèm `accessibilityLabel` "Tắt tiếng"/"Bật tiếng" và `accessibilityState`. Lựa chọn lưu bằng SecureStore,
  key `ai_trainer_muted_v1`. Thư viện giọng nói không có thì ẩn nút.
- Bật keep-awake khi vào màn camera; tắt khi sang màn tổng kết hoặc rời màn (unmount).

### 2.3. Bộ lập lịch lời nhắc (task 2, [LÕI])

`createCueScheduler()` là hàm thuần, nhận trạng thái từng khung (vi phạm, rep, `seconds_left`, `t_ms`) và trả lệnh hiển thị/nói:
- **Banner chỉ một lỗi** mỗi lúc, ưu tiên `critical` > `warning` > partial. Lỗi ưu tiên thấp chỉ hiện khi lỗi cao hơn đã hết và đã đủ
  thời gian tối thiểu.
- **`BANNER_MIN_MS = 1200`**, tính từ lúc banner hiện. Banner không kéo dài thêm sau khi lỗi hết nếu đã đủ 1.200 ms. Phải giữ đúng hành vi
  đang được AITR-14 khẳng định (banner tắt ở khung F9; khung F13 rung cả 80 lẫn 300).
- **Lời nói:**
  - mỗi mã lỗi có thời gian chờ 4.000 ms (cùng mã lặp lại trong 4 giây thì không nói lại);
  - lỗi `critical` được ngắt lời câu đang nói;
  - nói `correction_cue` của lỗi nếu có, không có thì nói tên lỗi.
- **Đọc số rep** khi rep hoàn thành (thay cho tiếng bíp, vì phát bíp cần thêm một thư viện âm thanh nữa); không đè lên lời nhắc lỗi đang
  nói. Đọc đếm ngược "3", "2", "1", "Bắt đầu", mỗi câu đúng một lần.
- Giữ nguyên `trainer-engine.ts:vibrationsFor` (rung như hiện nay).

### 2.4. Căn khung dung sai (task 3, [LÕI])

Hàm mới trong `alignment.ts` với `ALIGN_GRACE_MS = 400`. Một khung "chưa sẵn sàng" cách khung sẵn sàng gần nhất dưới 400 ms thì đếm ngược
chạy tiếp; từ 400 ms trở lên mới đặt lại. `last_ready_ms` nằm trong context của engine, không thêm key vào `AlignmentState` hay
`EngineStep`. FCAF-08, FCAF-09, FCAF-12 và AITR-13 phải tiếp tục pass.

### 2.5. Plank: đồng hồ giữ và lưu hiệp (task 4, [LÕI])

- Overlay "Giữ m:ss" (token chữ `numberXL` của theme) lấy giá trị từ `src/utils/pose/hold-timer.ts:createHoldTimer` (module
  `fe-pose-engine-v3`). Không thấy người thì đồng hồ dừng. Màn tổng kết hiện thời gian giữ.
- Lưu hiệp: `buildAiHoldSetRequest` và nhánh isometric trong `useSaveAiSet`.
  - `createAiSet` nhận `{set_type: 'working', source: 'ai_realtime', duration_seconds, rep_events: []}`.
  - Phân tích tư thế gửi `detected_rep_count: null`.
  - Giữ dưới 1 giây thì không lưu.
  - Dùng lại `src/screens/workout/set-logic.ts:parseSetInput` (nhánh thời lượng) và `requests.ts:buildPoseAnalysisRequest`.
  - Chỉ gọi endpoint đã có, không đổi API.

### 2.6. Tổng kết: "Cách sửa" và "Vì sao?" (task 5, [LÕI])

- **"Cách sửa":** mỗi lỗi trong danh sách có thêm dòng "Cách sửa: …" lấy từ `correction_cue`, đặt trong một `Text` riêng. Không có cue thì
  không có dòng này. Dòng `'{title} • {n} lần'` giữ nguyên (AITR-15).
- **Nút "Vì sao?":** mở tấm theo mẫu `ConfirmDiscard.tsx`, có `accessibilityViewIsModal` và nút "Đóng" có nhãn. Tấm hiện:
  - góc đo được so với ngưỡng ± biên;
  - định nghĩa góc, mức bằng chứng (A/B/C), tài liệu, MAE đo;
  - nhãn "chưa duyệt" nếu `status: "draft"`.
  Dữ liệu đọc từ `shared/constants/pose-rules-provenance.json` (C6, spec `ai-pose-standards-v3` §2.3). Không có item thì ghi "Chưa có nguồn".
- **Giao diện:** theo token của `src/styles/theme.ts` và bộ ảnh mẫu `docs/ui-refs/pro-dark/`; không viết mã màu; nội dung bằng tiếng Việt.

### 2.7. [CẮT ĐƯỢC] Cắt theo thứ tự, mục đầu cắt trước

Tự kết thúc hiệp khi đứng yên lâu → khen rep sạch → trạng thái "Ra khỏi khung hình" → chấm form từng rep có icon và nhãn chữ → thẻ hướng
dẫn đặt máy theo `view`/`mode` → đọc tóm tắt cuối hiệp. Nếu vẫn vượt thời gian thì cắt tiếp tấm "Vì sao?" (giữ "Cách sửa").

## 3. Ngoài phạm vi

- Không đổi ngưỡng luật (module `fe-pose-rules-v3`), engine đo (module `fe-pose-engine-v3`) hay API backend.
- Không thêm thư viện ngoài `expo-speech`, `expo-keep-awake`; không thêm thư viện phát âm thanh.
- Không sửa file core (`jest.config.js`, `jest.setup.ts`, `src/services/api/`, `src/styles/theme.ts`, `src/app/_layout.tsx`…).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/features/fe-pose-engine-v3.md` §2.3 (`createHoldTimer`), `docs/features/ai-pose-standards-v3.md` §2.3 (C6).
- `docs/features/fe-ai-trainer.md`, `docs/features/fe-camera-framing.md` (hành vi và test AITR, FCAF phải giữ).
- `docs/ui-refs/pro-dark/README.md`, `docs/guides/frontend-standards.md` §10 (UI/UX, trợ năng).
- `frontend/src/screens/ai-trainer/` (`ViolationBanner.tsx:mistakeTitle`, `trainer-engine.ts:vibrationsFor/bannerCodes`,
  `framing.ts:framingHint`, `ConfirmDiscard.tsx`, `RoundIconButton.tsx`); `frontend/test-utils/fe-ai-trainer-screen.tsx`
  (`renderTrainer`, `runToTracking`, `sendSeq`).

## 5. Test cases

Mỗi test phải bắt đầu tên bằng ID (`it('AIUX-01 …')`). Thư viện native được giả bằng `jest.mock` trong từng file test.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| AIUX-01 | Cue scheduler | Một khung có cả lỗi `critical` và `warning` | Banner và lời nói chỉ có lỗi critical; lỗi warning hiện sau khi critical hết và đã đủ thời gian tối thiểu |
| AIUX-02 | Banner tối thiểu | Lỗi chỉ kéo dài 1 khung | Banner còn ít nhất 1.200 ms rồi tắt; AITR-14 vẫn pass |
| AIUX-03 | Thời gian chờ lời nói | Cùng mã lỗi lặp lại trong 4 giây; rồi sau 4 giây | Không nói lại; sau 4 giây nói lại; `speak` dùng `correction_cue` (hoặc tên lỗi) với `language: 'vi-VN'` |
| AIUX-04 | Nút tắt tiếng | Bấm "Tắt tiếng" rồi có lỗi; mount lại màn | Nút có label và `accessibilityState`; khi tắt không gọi `speak`; trạng thái khôi phục được qua SecureStore giả |
| AIUX-05 | Adapter lỗi, keep-awake | `require` thư viện ném lỗi; vào màn camera rồi sang tổng kết, rồi unmount | Màn không crash, nút tắt tiếng ẩn; keep-awake bật ở màn camera, tắt khi sang tổng kết và khi unmount |
| AIUX-06 | Đếm ngược bằng giọng | `seconds_left` 3 → 2 → 1 → bắt đầu | Nói "3", "2", "1", "Bắt đầu", mỗi câu đúng một lần |
| AIUX-07 | Căn khung dung sai | Khung chưa sẵn sàng cách khung sẵn sàng gần nhất dưới 400 ms; rồi từ 400 ms trở lên | Dưới 400 ms đếm ngược chạy tiếp; từ 400 ms đặt lại; FCAF-08, FCAF-09, FCAF-12, AITR-13 vẫn pass |
| AIUX-08 | Đọc số rep | Rep hoàn thành khi đang nói lời nhắc lỗi | Số rep được đọc sau, không đè lời nhắc đang nói |
| AIUX-09 | Đồng hồ plank | Chuỗi plank tổng hợp, có đoạn không thấy người | Hiện "Giữ 0:12" theo `t_ms`; không thấy người thì đồng hồ dừng |
| AIUX-10 | Lưu hiệp plank | Giữ 12 giây rồi lưu; giữ 0,5 giây rồi lưu | `createAiSet` nhận `{set_type: 'working', source: 'ai_realtime', duration_seconds: 12, rep_events: []}`, phân tích gửi `detected_rep_count: null`; dưới 1 giây không gọi API |
| AIUX-11 | "Cách sửa" | Lỗi có `correction_cue`; lỗi có cue null | Có dòng "Cách sửa: …" với cue; cue null thì không có dòng; dòng `'{title} • {n} lần'` giữ nguyên (AITR-15) |
| AIUX-12 | Tấm "Vì sao?" | Bấm "Vì sao?" của một lỗi có item provenance; lỗi không có item | Tấm có `accessibilityViewIsModal`, hiện góc đo so với ngưỡng, mức bằng chứng, tài liệu; không có item thì "Chưa có nguồn"; nút "Đóng" có label |
| AIUX-13 | [CẮT ĐƯỢC] Hướng dẫn đặt máy, chấm từng rep | Bài `side`/`front`; hiệp có rep 2 lỗi | Thẻ hướng dẫn theo `view`/`mode`; rep 2 có icon và nhãn "Rep 2: có lỗi", không chỉ dựa vào màu |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

1. Thêm thư viện được phép (`allow_new_dependencies: yes`) nhưng **chỉ** hai gói ở §2, cài bằng `npx expo install`. Không có mạng tới npm
   thì dừng và ghi câu hỏi, không tự viết thay thế.
2. Tăng `version` 0.3.0 là bắt buộc cùng lúc thêm thư viện native (xem §2). Không đổi `runtimeVersion` policy trong `app.config.js`.
3. Không thêm `Text` chỉ gồm một chữ số vào màn đang tập (test có sẵn dùng `getByText('1'|'3')`). Grep test có sẵn trước khi đổi banner.
4. Việc của người sau khi merge:
   - cài APK 0.3.0 lên máy demo; cài giọng tiếng Việt cho TTS; thử tắt tiếng; để quá thời gian tắt màn hình xem màn có giữ sáng không;
   - lưu một hiệp plank rồi xem trong lịch sử. Android 11+ không phát tiếng thì kiểm tra manifest có `<queries>` cho `TTS_SERVICE`;
   - đánh giá heuristic "sau" theo cùng checklist với bản 0.2.0.
5. Mọi file theo `frontend-standards.md` §5, §10; không `any`, không `console.log`, không màu viết cứng. Không làm gãy test có sẵn.
