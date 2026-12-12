# 06. Đánh giá đếm rep, bắt lỗi kỹ thuật và độ khớp App–Worker (E7, E8 & Parity)

> Trả lời câu hỏi nghiên cứu **RQ5**: *Luật đếm rep và bắt lỗi chạy trên đúng engine của app (TypeScript) và worker (Python) cho kết quả đúng đến đâu, và hai engine khớp nhau ở mức nào?*
> Hồ sơ kết quả gốc (luật v2 hiện hành): [`results/20261211-e7-reps-ec3d/`](results/20261211-e7-reps-ec3d/), [`results/20261211-e8-form-py-v3/`](results/20261211-e8-form-py-v3/), [`results/20261211-e8-form-ts-v3/`](results/20261211-e8-form-ts-v3/), [`results/20261211-e8-form-ts-legacy/`](results/20261211-e8-form-ts-legacy/), [`results/20261211-e8-parity/`](results/20261211-e8-parity/).
> Hồ sơ thí nghiệm đối chứng Cổng 1 (ablation): [`results/20261212-e7-reps-ec3d-after/`](results/20261212-e7-reps-ec3d-after/), [`results/20261212-e8-form-*-after/`](results/20261212-e8-form-ts-v3-after/), [`results/20261212-e8-parity-after/`](results/20261212-e8-parity-after/).

---

## 1. Thiết lập đánh giá (chạy trên đúng mã nguồn sản phẩm)

- **Dữ liệu kiểm tra (tách biệt hoàn toàn khỏi train):** Toàn bộ **`88` chuỗi** thuộc người tập thứ 4 (`Vidit`) của bộ EC3D (`32` chuỗi `walking-lunge`, `31` chuỗi `barbell-back-squat`, `25` chuỗi `plank`), được chuyển sang định dạng C4 `sw-landmarks/v1` bằng lệnh `python -m app.eval.rep_form synth-ec3d --split test --seed 0` (chiếu 3D → 2D góc nghiêng kèm mô hình nhiễu khớp lấy từ E1/E2 của `BlazePose Full`).
- **Ba cấu hình engine được chạy trên cùng 88 chuỗi C4:**
  1. `py-v3`: Engine Python của worker (`app.video_worker.analyzer.PoseAnalyzer` + `PoseStabilizer`).
  2. `ts-v3`: Engine TypeScript của app (`frontend/src/screens/ai-trainer/pose-session.ts`, profile `v3`: `stabilizer = true`, `margin = true`).
  3. `ts-legacy`: Engine TypeScript của app với profile `legacy` (`stabilizer = true`, `margin = false`), dùng để tách riêng tác động của `margin_deg`.
- **Ghi chú về RepCount-A:** theo [01-data-sources.md](01-data-sources.md), RepCount-A là nguồn phụ (*"chỉ khi kịp"*) và hiện chưa chạy do ưu tiên nguồn lực cho EC3D và fine-tune GPU E9; số liệu đếm rep nhiều chu kỳ trên video dài (RepCount-A) được ghi nhận là **chưa có số liệu** cho đợt này và đưa vào hướng mở rộng.

---

## 2. Kết quả E7: Đánh giá đếm rep trên 88 chuỗi EC3D test

### 2.1. Bảng kết quả trên luật v2 hiện hành (`20261211-e7-reps-ec3d`)

Cả 3 cấu hình (`py-v3`, `ts-v3`, `ts-legacy`) cho kết quả đếm rep **giống nhau tuyệt đối từng chuỗi**:

| Phạm vi | Số chuỗi (`n`) | `MAE [CI95]` | `nMAE` | `OBO [CI95]` (lệch ≤ 1 rep) | `Exact [CI95]` (đếm đúng tuyệt đối) |
|---|---:|---:|---:|---:|---:|
| **Tổng cộng (cả 3 bài)** | 88 | `0,5000 [0,3977; 0,6023]` | 0,5000 | `1,0000 [1,0000; 1,0000]` | `0,5000 [0,3977; 0,6023]` |
| `walking-lunge` | 32 | **0,1250** | 0,1250 | 1,0000 | **0,8750** (28/32) |
| `barbell-back-squat` | 31 | 0,4839 | 0,4839 | 1,0000 | 0,5161 (16/31) |
| `plank` *(isometric)* | 25 | 1,0000 | 1,0000 | 1,0000 | 0,0000 *(quy ước isometric)* |

**Giải thích định lượng cho từng bài:**

1. **`walking-lunge` đạt 87,50% đúng tuyệt đối (`MAE = 0,1250`):** chỉ 4/32 chuỗi bị bỏ sót rep khi biên độ gối chưa vượt đủ ngưỡng kết thúc rep.
2. **`plank` ghi nhận `exact = 0,0000` hoàn toàn do khác biệt quy ước:** trong EC3D mỗi chuỗi 1 lần giữ plank mang nhãn `rep_count = 1`, trong khi bộ luật của Smart Workout khai báo `plank` ở chế độ `mode: "isometric"` nên engine **cố ý trả `rep_count = 0`** và tính thời gian giữ `hold_ms` thay vì đếm rep. Nếu chỉ tính hai bài đếm rep thật (`walking-lunge` + `barbell-back-squat`, `n = 63`), tỉ lệ đúng tuyệt đối là **44/63 = 69,84%** (`MAE = 0,3016`, `OBO = 1,0000`).
3. **`barbell-back-squat` đạt 51,61% (16/31):** nhiều chuỗi đơn lẻ trong EC3D bắt đầu hoặc kết thúc khi người tập `Vidit` chưa đứng duỗi thẳng gối hoàn toàn vượt ngưỡng `extended_deg = 160°` (hoặc biên độ bị cắt ngắn ở đầu/cuối chuỗi 1-rep của bộ dữ liệu).

---

## 3. Kết quả E8: Đánh giá bắt lỗi kỹ thuật trên EC3D test (`n_scored = 68`)

Trong 88 chuỗi test của `Vidit`, có `20` chuỗi thuộc 3 nhãn không có check tương ứng (`Lunges/knee_passes_toe`: 10, `SQUAT/feet_too_wide`: 5, `SQUAT/knees_inward`: 5), nên bộ chấm E8 tính điểm trên **`n_scored = 68` chuỗi** có nhãn bao phủ.

### 3.1. Kết quả theo từng mã lỗi trên luật v2 hiện hành (`20261211-e8-form-*`)

| Bài tập | Mã lỗi | Hỗ trợ (`support`) | `py-v3` (`TP/FP/FN` → `P / R / F1`) | `ts-v3` & `ts-legacy` (`TP/FP/FN` → `P / R / F1`) | Phân tích nguyên nhân |
|---|---|---:|---|---|---|
| `Lunges` | `partial_rom` | 10 | **9 / 1 / 1** → `0,9000 / 0,9000 / 0,9000` | **9 / 1 / 1** → `0,9000 / 0,9000 / 0,9000` | **Hoạt động rất chính xác** (`F1 = 0,9000`, báo nhầm trên 12 chuỗi đúng = `0,00` lần/phút). |
| `Plank` | `PLANK_HIP_PIKE` | 9 | `9 / 16 / 0` → `0,3600 / 1,0000 / 0,5294` | `9 / 16 / 0` → `0,3600 / 1,0000 / 0,5294` | Kích hoạt 25/25 chuỗi do **EC3D xoay trục thân thẳng đứng (`~89°`)**, không phải lỗi engine ([05-exercise-standards.md](05-exercise-standards.md) §3). |
| `Plank` | `PLANK_HIP_SAG` | 9 | `9 / 16 / 0` → `0,3600 / 1,0000 / 0,5294` | `9 / 16 / 0` → `0,3600 / 1,0000 / 0,5294` | Kích hoạt 25/25 chuỗi vì ngay chuỗi `correct` EC3D có `min_sha` trung vị `151,2° < 160°` và góc không dấu gộp cả võng lẫn gù. |
| `SQUAT` | `SQUAT_BACK_ROUNDING` | 7 | `0 / 1 / 7` → `0,0000 / 0,0000 / 0,0000` | `0 / 0 / 7` → `— / 0,0000 / —` | Nhãn `front_bent` của EC3D có góc hông trung vị `69,9°` (lớn hơn ngưỡng `40°` và thậm chí lớn hơn squat đúng `47,1°`); ngưỡng `40°` bắt cong lưng rất nặng, không tương đương định nghĩa `front_bent` của EC3D. |
| `SQUAT` | `SQUAT_SHALLOW_DEPTH` | 4 | `0 / 0 / 4` → `— / 0,0000 / —` | `0 / 1 / 4` → `0,0000 / 0,0000 / 0,0000` | Người tập `Vidit` rất dẻo: ngay cả 4 chuỗi `not_low_enough` của `Vidit` cũng hạ góc gối tới `59,7°; 67,2°; 71,2°; 78,9°` — tất cả đều nhỏ hơn `flexed_deg = 90°` (và nhỏ hơn cả ngưỡng train ROC `84°`!). |
| **Tổng hợp** | `macro_f1` | 68 | **0,4897** | **0,4897** | `ts-v3` và `ts-legacy` giống hệt nhau vì luật v2 chưa gắn `margin_deg`. |

> **Ghi chú trung thực về `SQUAT_SHALLOW_DEPTH` trên `Vidit`:** Trong tập train (3 người `Hugues/Isinsu/Sena`), lớp `not_low_enough` có `AUC = 0,97` với ngưỡng góc gối thật `78,24°` (ánh xạ `84°`). Nhưng người test `Vidit` hạ rất sâu ngay cả ở các rep bị gán nhãn "chưa đủ sâu" (`59,7°–78,9°`). Đây là minh chứng thực nghiệm rõ ràng cho mối đe doạ tính hợp lệ đã nêu trước ở [02-methodology.md](02-methodology.md) §5 (*"EC3D chỉ có 4 người tập, ngưỡng có thể chưa tổng quát"*).

---

## 4. So sánh đối chứng Trước (`20261211-*`) vs Sau thử nghiệm Cổng 1 (`20261212-*-after`)

Bảng đối chiếu trực tiếp giữa luật v2 gốc (`e9b7aa62...`) và bản thử nghiệm ablation Cổng 1 (`cbb16eee...`: Squat `162/84/120`, Lunge `flexed 91`, gắn `margin_deg = round(MAE_E2)` cho 7 check `joint_angle`) trên **cùng 88 chuỗi C4 EC3D test (`seed = 0`)**:

| Chỉ số (EC3D test, `n = 88`) | Luật v2 gốc (`20261211-*`) | Ablation Cổng 1 (`20261212-*-after`) | Biến thiên (Sau − Trước) |
|---|---:|---:|---|
| E7 Tổng thể `exact` / `MAE` | **0,5000** / **0,5000** | 0,4432 / 0,5568 | −5,68 pp / +0,0568 (kém hơn) |
| E7 `barbell-back-squat` `exact` / `MAE` | **0,5161** (16/31) / **0,4839** | 0,3548 (11/31) / 0,6452 | **−16,13 pp** (mất 5 rep do nâng `extended_deg: 160 → 162`) |
| E7 `walking-lunge` `exact` / `MAE` | 0,8750 (28/32) / 0,1250 | 0,8750 (28/32) / 0,1250 | Không đổi |
| E8 `Lunges/partial_rom` (`TP / FP / FN`, `F1`) | **9 / 1 / 1 (`F1 = 0,9000`)** | 9 / 4 / 1 (`F1 = 0,7826`) | **−11,74 pp F1** (+3 FP do siết `flexed_deg: 100 → 91`) |
| E8 `SQUAT` báo nhầm chuỗi đúng (`py-v3`) | `3,2316` lần/phút (1 FP) | **0,0000** lần/phút (0 FP) | **Tốt hơn** (triệt tiêu FP nhờ `margin_deg: 11`) |
| E8 `ts-v3` vs `ts-legacy` trên `Plank/PLANK_HIP_SAG` | Cùng `9/16/0` (`F1 = 0,5294`) | `ts-v3`: `7/16/2` (`F1 = 0,4375`); `ts-legacy`: `9/16/0` | Minh chứng cơ chế `margin_deg = 6` (`< 154°`) thực sự kích hoạt khác biệt giữa `v3` và `legacy` |
| E8 `macro_f1` (`py-v3` / `ts-v3` / `ts-legacy`) | `0,4897 / 0,4897 / 0,4897` | `0,6138 / 0,5832 / 0,6138` | Tăng chủ yếu do hết ca `0 TP + 1 FP` ở Squat (chuyển `F1` từ `0,0` sang `—` không tính trung bình) |
| Parity `ts-v3 ↔ py-v3` (`jaccard_mean`) | 0,9659 (85/88 khớp tuyệt đối) | **0,9886** (86/88 khớp tuyệt đối) | **+2,27 pp** (100% khớp cả Squat và Lunge; lệch 2 chuỗi Plank do `margin_deg` + debounce khung/ms) |
| Test tích hợp Frontend (`fe-pose-*.test.ts`) | **267/267 PASS** (7/7 suite) | 264/267 (fail `FPRV-01` & 2 ca `PENG-06`) | `margin_deg = 11` trên `min_deg = 40` làm lọc mất lỗi gù lưng `25°` (400 ms) trong `PENG-06` |

> **Kết luận từ bảng đối chứng:** Nhờ chạy thí nghiệm kiểm chứng trước–sau đầy đủ, nhóm phát hiện kịp thời rằng áp dụng máy móc đề xuất E6 làm giảm chất lượng đếm rep Squat, giảm F1 Lunge và gây hồi quy ca test `PENG-06`, từ đó chốt **Phương án A** (giữ nguyên luật v2 ổn định trong `pose-rules.json`, nâng cấp provenance C6 đầy đủ và lưu giữ cả hai bộ kết quả phục vụ vòng tối ưu sau).

---

## 5. Độ khớp App (TypeScript) ↔ Worker (Python) — Parity

Trích từ [`results/20261211-e8-parity/parity.md`](results/20261211-e8-parity/parity.md) (luật v2 gốc, `88/88` chuỗi):

| Chỉ số độ khớp (`ts-v3` so với `py-v3`) | Luật v2 gốc (`20261211`) | Ablation (`20261212-after`) | Đánh giá |
|---|---:|---:|---|
| Số chuỗi so sánh (`n_compared` / `n_missing`) | `88 / 0` | `88 / 0` | Đủ 100% chuỗi |
| Lệch SHA-256 bảng luật (`n_rules_mismatch`) | **0** | **0** | Một nguồn luật duy nhất (`pose-rules.json`) |
| **Tỉ lệ khớp số rep (`rep_count_match_rate`)** | **1,0000 (88/88)** | **1,0000 (88/88)** | Khớp hoàn hảo 100% giữa điện thoại và máy chủ |
| **Chênh thời điểm bắt đầu rep (`mean` / `median`)** | **0,0 ms / 0,0 ms** | **0,0 ms / 0,0 ms** | Không có sai lệch đồng bộ pha |
| **Độ khớp tập mã lỗi (`jaccard_mean`)** | **0,9659** (85/88 chuỗi Jaccard = 1,0) | **0,9886** (86/88 chuỗi Jaccard = 1,0) | Rất cao |

**Phân tích 3 chuỗi lệch nhỏ ở bản gốc (`20261211-e8-parity`, 3/88 chuỗi Squat):**

1. `ec3d:SQUAT:Vidit:1:7` và `2:1`: chênh đúng 1 mã lỗi ở biên thời gian do **khác biệt kiến trúc debounce đã biết** — worker Python debounce theo số khung (`round(150 ms × fps / 1000)`), còn app TypeScript debounce theo mốc thời gian thực (`ms`).
2. `ec3d:SQUAT:Vidit:5:1`: app ghi mã `SQUAT_SHALLOW_DEPTH` vào `mistake_counts`, còn worker chỉ ghi cờ `is_full_rom = false` trong `rep_events` mà không đưa mã partial vào `mistake_counts`.

Các khác biệt còn lại (`count_unit = "issues"` ở app so với `"frames"` ở worker; `evaluated_frames`) đã được ghi rõ trong hợp đồng C5 và báo cáo parity, không ảnh hưởng tới kết quả đếm rep hay chấm điểm tổng quát của người tập.
