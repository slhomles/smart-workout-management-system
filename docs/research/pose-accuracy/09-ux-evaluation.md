# 09. Đánh giá trải nghiệm người dùng và mức độ báo nhầm (E11)

> Trả lời một phần câu hỏi nghiên cứu **RQ7**: *Trải nghiệm tập với Camera AI được cải thiện như thế nào, và tần suất báo nhầm trên các chuỗi tập đúng là bao nhiêu?*
> Hồ sơ kết quả gốc: [`results/20261211-e8-form-py-v3/form_metrics.md`](results/20261211-e8-form-py-v3/form_metrics.md), [`results/20261211-e8-form-ts-v3/form_metrics.md`](results/20261211-e8-form-ts-v3/form_metrics.md), [`results/20261212-e8-form-ts-v3-after/form_metrics.md`](results/20261212-e8-form-ts-v3-after/form_metrics.md).

---

## 1. Chỉ số báo nhầm mỗi phút trên chuỗi làm đúng (E11 — Replay EC3D test)

Một trong những nguyên nhân lớn nhất làm giảm trải nghiệm của người dùng khi tập với AI là **báo lỗi sai liên tục** (false alarm) trong lúc người tập đang làm đúng kỹ thuật. Chỉ số E11 đo số lần phát cảnh báo lỗi trên mỗi phút tập (`alarms / minute`) trên toàn bộ **`29` chuỗi gán nhãn `correct`** (tổng thời lượng `1,3578` phút = `81,5` giây) của người tập test `Vidit`:

| Phạm vi (chuỗi `correct` của `Vidit`) | Số chuỗi | Tổng thời lượng (phút) | `ts-v3` (app, luật v2 hiện hành) | `py-v3` (worker, luật v2 hiện hành) | `ts-v3` / `py-v3` (ablation Cổng 1) |
|---|---:|---:|---:|---:|---:|
| **`walking-lunge` (`correct`)** | 12 | 0,7022 | **0,0000** (0 báo nhầm) | **0,0000** (0 báo nhầm) | **0,0000** (0 báo nhầm) |
| **`barbell-back-squat` (`correct`)** | 10 | 0,3094 | **0,0000** (0 báo nhầm) | `3,2316` (1 báo nhầm) | **0,0000** (0 báo nhầm) |
| **Gộp Squat + Lunge *(không dính lỗi xoay EC3D)*** | **22** | **1,0116** | **0,0000 (0 báo nhầm)** | `0,9885` (1 báo nhầm) | **0,0000 (0 báo nhầm)** |
| `plank` (`correct`) *(dính lỗi xoay trục EC3D)* | 7 | 0,3461 | `40,4494` (14 báo nhầm) | `40,4494` (14 báo nhầm) | `40,4494` (14 báo nhầm) |
| **Tổng cộng 3 bài (gồm cả Plank EC3D)** | 29 | 1,3578 | `10,3110` (14 báo nhầm) | `11,0475` (15 báo nhầm) | `10,3110` (14 báo nhầm) |

### Phân tích chỉ số E11

1. **Trên 2 bài tập hợp lệ về hình học (Squat & Lunge — `22` chuỗi làm đúng):** engine của app (`ts-v3`) đạt **`0,0000` báo nhầm/phút** (`0` cảnh báo sai trên toàn bộ 22 chuỗi!), nhờ kết hợp bộ lọc `Median + EMA` và debounce thời gian `150 ms`. Engine worker (`py-v3`) chỉ phát sinh `1` báo nhầm trên 1 chuỗi Squat ở luật gốc (`0,99` lần/phút khi gộp 2 bài) và giảm về `0` khi có `margin_deg`.
2. **Vì sao Plank trên EC3D ghi nhận `40,45` lần/phút (14 cảnh báo / 7 chuỗi đúng):** mỗi chuỗi Plank đúng dài trung bình chỉ ~3 giây nhưng bị kích hoạt đồng thời cả `PLANK_HIP_PIKE` (7 lần) và `PLANK_HIP_SAG` (7 lần) do đặc thù bộ dữ liệu EC3D xoay cứng đoạn thân thẳng đứng (`~89°`) và tư thế gối hơi chùng (`min_sha` trung vị `151,2°`, phân tích đầy đủ tại [05-exercise-standards.md](05-exercise-standards.md) §3). Con số `40,45` này **là nhiễu đặc thù của bộ dữ liệu EC3D**, không phản ánh tỉ lệ báo nhầm của app khi quay plank nằm ngang thật; dù vậy báo cáo vẫn công bố đầy đủ cả số tổng (`10,31` lần/phút) và số tách riêng Squat + Lunge (`0,00` lần/phút) để đảm bảo minh bạch.

---

## 2. Các cải tiến trải nghiệm Camera AI đã triển khai trong phiên bản v3

Ngoài việc ổn định bộ đếm/chấm lỗi, đợt nâng cấp `fe-ai-trainer-ux-v3` (PR #123, đã hợp nhất vào `main` và phát hành trong bản build APK `0.3.0`) bổ sung các tính năng UX cốt lõi giải quyết trực tiếp những điểm khó dùng khi tự tập một mình với điện thoại đặt xa:

1. **Nhắc sửa tư thế bằng giọng nói tiếng Việt (`expo-speech`):** đọc ngắn gọn các nhắc nhở lỗi ưu tiên và đếm nhịp để người tập không phải ngoái cổ nhìn màn hình khi đang squat, plank hoặc chống đẩy (tránh tự làm sai tư thế vì nhìn điện thoại). Có cơ chế giãn cách thời gian (cooldown) giữa các câu nhắc tránh nói chồng chéo gây khó chịu.
2. **Giữ sáng màn hình tự động (`expo-keep-awake`):** ngăn điện thoại tắt màn hình giữa hiệp tập kéo dài (đặc biệt khi tập plank isometric hoặc chuỗi nhiều rep).
3. **Hướng dẫn canh khung trực quan trước khi tập:** hiển thị rõ trạng thái toàn thân trong khung hình và góc quay nghiêng (`framing` + `alignment`) kèm chỉ dẫn điều chỉnh vị trí đứng.
4. **Cơ chế biên dung sai có trễ (`margin_deg` hysteresis):** kiến trúc engine đã hỗ trợ đầy đủ cả trên TypeScript và Python (kiểm chứng bằng bộ hợp đồng chung `shared/eval-contracts/margin-cases.v1.json`), sẵn sàng bật khi hoàn tất hiệu chỉnh hệ số biên an toàn với bộ lọc EMA ở vòng tiếp theo.

---

## 3. Đánh giá heuristic và kiểm thử người dùng thực tế

- **Trạng thái hiện tại:** **chưa có số liệu** — chờ thực hiện kiểm thử trực tiếp trên thiết bị thật (bản build APK `0.3.0`) với người dùng cuối.
- **Kế hoạch kiểm thử thực địa đề xuất (để bổ sung trực tiếp vào mục này):**
  1. Tuyển 3–5 người tập (cả người mới và người có kinh nghiệm gym) thực hiện tối thiểu 3 bài (`barbell-back-squat`, `push-up`, `plank`), mỗi người 2 hiệp trên bản trước nâng cấp (`legacy` / không giọng nói) và bản v3 (`APK 0.3.0`).
  2. Ghi nhận định lượng: (a) thời gian từ lúc mở màn hình đến khi canh xong khung tập được (giây); (b) số lần báo lỗi nhầm thực tế trên video quay ngang chuẩn (đặc biệt với bài Plank để xác nhận hết hoàn toàn nhiễu EC3D); (c) tỉ lệ câu nhắc giọng nói nghe rõ và hữu ích.
  3. Đánh giá định tính theo 10 nguyên tắc heuristic của Nielsen (trạng thái hệ thống rõ ràng, phòng ngừa lỗi khi đặt sai góc/thiếu sáng, phản hồi kịp thời không gây rối) và thang điểm SUS (System Usability Scale).
