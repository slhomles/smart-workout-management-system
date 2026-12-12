# 05. Phương pháp dựng bộ tiêu chuẩn bài tập và hiệu chỉnh ngưỡng (E6)

> Trả lời câu hỏi nghiên cứu **RQ4**: *Bộ tiêu chuẩn (ngưỡng góc và vùng dung sai) cho từng bài tập có căn cứ gì: tài liệu sinh cơ học, sai số đo, hay dữ liệu có nhãn?*
> Hồ sơ nguồn gốc chuẩn hoá: [`shared/constants/pose-rules-provenance.json`](../../../shared/constants/pose-rules-provenance.json).
> Hồ sơ kết quả gốc: [`results/20261211-e6-calibrate/`](results/20261211-e6-calibrate/) (đề xuất trên luật gốc) và [`results/20261212-e6-calibrate-after/`](results/20261212-e6-calibrate-after/) (thử nghiệm ablation Cổng 1).

---

## 1. Quy trình 3 lớp và phân hạng mức bằng chứng

Mỗi mục ngưỡng (`rep`, `hold`, hoặc từng `<MISTAKE_CODE>`) của cả 15 bài tập trong `shared/constants/pose-rules.json` (tổng cộng **32 mục**) được thẩm định qua 3 lớp độc lập theo [02-methodology.md](02-methodology.md) §4.4:

1. **Lớp 1 — Tài liệu sinh cơ học (`sources/literature.json`):** 14 bài báo có bình duyệt (PubMed PMID/DOI, trích đúng phần tóm tắt) kết hợp 15 trang hướng dẫn kỹ thuật ExRx. Có 21/32 mục gắn tối thiểu một nghiên cứu bình duyệt; 11 mục còn lại mới có trang ExRx.
2. **Lớp 2 — Sai số đo của mô hình chạy trên app (E2):** gắn sai số `MAE` và giới hạn đồng thuận `LoA 95%` của `blazepose-full@0.10.30+5134a3aad27a` (góc `side`) vào đúng phép đo tương ứng, đồng thời dùng phương trình hồi quy tuyến tính từ E2 để đổi ngưỡng góc thật sang góc đo được (`mapped_measured`) và đề xuất biên dung sai `margin_deg_suggested = round(MAE)`.
3. **Lớp 3 — Dữ liệu có nhãn (chỉ dùng tập `train`):**
   - **ROM trên Penn Action `train`:** phân bố `p10 / p50 / p90` cho 4 bài trùng lớp (`barbell-back-squat` 82 video / 6.877 khung, `push-up` 81 video / 4.051 khung, `barbell-bench-press` 34 video / 2.078 khung, `pull-up` 26 video / 1.917 khung).
   - **ROC trên EC3D `train`** (3 người tập `Hugues`, `Isinsu`, `Sena`; hoàn toàn tách khỏi người thứ 4 `Vidit` dùng cho test): tính AUC Mann–Whitney kèm `CI95` bootstrap theo người tập và tìm ngưỡng tối ưu theo chỉ số Youden (`TPR − FPR`) và F1 lớn nhất.

### Tổng hợp mức bằng chứng sau cập nhật `pose-rules-provenance.json`

Mức bằng chứng được công cụ `app.eval.standards` tự động tính từ trường dữ liệu có thật (`python -m app.eval.standards check` đạt **`OK 15 exercises`**, khớp tuyệt đối `rules_sha256 = e9b7aa62b76a71fcd7ec087d54bdc8fc95eda0e7d6b130d070d11cbad1bd87b6`):

| Mức bằng chứng | Định nghĩa tự động | Trước E6 | Sau E6 | Tỉ trọng |
|---|---|---:|---:|---:|
| **Mức A** | Tài liệu + ROC trên dữ liệu lỗi có nhãn (EC3D train) | 0 | **6** | 18,8% |
| **Mức B** | Tài liệu + (sai số đo E2 hoặc ROM Penn train) | 0 | **20** | 62,5% |
| **Mức C** | Chỉ có tài liệu (chưa có phép đo E2/dữ liệu nhãn tương ứng) | 32 | **6** | 18,8% |
| **Tổng cộng** | 15 bài tập (`reps`: 14, `isometric`: 1) | 32 | **32** | 100% |

Trong đó **12/32 mục** đã được rà soát chi tiết tại Cổng 1 (`status = "reviewed"`), 20 mục còn lại giữ `status = "draft"` cho các vòng kiểm chứng tiếp theo. Chi tiết từng thẻ luật nằm ở [`results/20261211-e6-calibrate/rule-cards.md`](results/20261211-e6-calibrate/rule-cards.md).

---

## 2. Kết quả hiệu chỉnh E6 trên tập `train` và thẩm định từng nhóm đề xuất

Trích từ [`results/20261211-e6-calibrate/proposals.json`](results/20261211-e6-calibrate/proposals.json) và [`proposals.md`](results/20261211-e6-calibrate/proposals.md):

### 2.1. 6 mục đạt mức bằng chứng A (EC3D train ROC)

| Bài tập | Mục (`item_key`) | Phép đo | Ngưỡng hiện tại | Độ thật đề xuất (Youden) | Độ đo ánh xạ (BlazePose Full) | `AUC [CI95]` (EC3D train) | Thẩm định chuyên môn |
|---|---|---|---:|---:|---:|---:|---|
| `barbell-back-squat` | `SQUAT_SHALLOW_DEPTH` | `angle:hip-knee-ankle` | `flexed 90` / `partial 130` | `78,24°` | **`84°`** | **0,97** `[0,94; 1,00]` (`n=48`) | **Tín hiệu rất mạnh** (bất biến xoay). Lưu ý kiến trúc FSM: trong `RepCounter`, ngưỡng tách full ROM và rep nông là `flexed_deg`, không phải `partial_deg` (`flexed < partial < extended`). |
| `walking-lunge` | `rep` (`flexed_deg`) | `angle:hip-knee-ankle` | `100°` | `85,57°` | **`91°`** | **0,89** `[0,76; 0,95]` (`n=64`) | **Tín hiệu tốt** trên 3 người train, nhưng cần kiểm chứng tổng quát hoá sang người thứ 4 (`Vidit`) do cỡ mẫu `n_subjects = 3` rất nhỏ. |
| `plank` | `PLANK_HIP_PIKE` | `tilt:shoulder-hip:horizontal` | `max 25°` | `89,22°` | *unmapped* | 0,75 `[0,61; 0,89]` (`n=57`, gần đúng) | **LOẠI BỎ (nhiễu dữ liệu EC3D):** giá trị `89,22°` không phải kỹ thuật plank thật — xem phân tích mục 3. |
| `goblet-squat` | `GOBLET_TORSO_LEAN` | `tilt:hip-shoulder:vertical` | `max 45°` | `4,43°` | *unmapped* | 0,53 `[0,33; 0,82]` (`n=48`) | **LOẠI BỎ (nhiễu dữ liệu EC3D):** góc nghiêng thân luôn ~0–4° do EC3D xoay trục thân thẳng đứng; AUC tương đương đoán ngẫu nhiên. |
| `plank` | `PLANK_HIP_SAG` | `angle:shoulder-hip-ankle` | `min 160°` | `134,36°` | `154°` | **0,28** `[0,07; 0,54]` (`n=47`) | **LOẠI BỎ:** AUC = 0,28 (< 0,5) do góc không dấu 0–180° không phân biệt được võng xuống và đẩy lên (mục 3). |
| `barbell-back-squat` | `SQUAT_BACK_ROUNDING` | `angle:shoulder-hip-knee` | `min 40°` | `91,38°` | `90°` | **0,21** `[0,00; 0,32]` (`n=48`) | **LOẠI BỎ:** trong EC3D, các ca `front_bent` thực tế nông hơn (`min_shk = 69,9°`) so với squat sâu đúng (`47,1°`), khiến AUC ngược chiều `0,21`. |

### 2.2. Các đề xuất ROM mức B trên Penn Action `train`

| Bài tập | `n_videos` / `n_frames` | ROM `p10 / p50 / p90` (°) | Hiện tại (`F / P / E`) | Ánh xạ BlazePose Full (`F / P / E`) | Thẩm định chuyên môn |
|---|---:|---|---|---|---|
| `barbell-back-squat` | 82 / 6.877 | `66,0 / 116,3 / 170,1` | `90 / 130 / 160` | `78 / 120 / 162` | Nhất quán với ROC EC3D (`78°` gần `84°`) và Bloomquist 2013; tuy nhiên nâng `extended_deg` lên `162°` có nguy cơ bỏ lỡ rep đứng chưa khoá gối hoàn toàn (đã xác nhận ở thí nghiệm ablation mục 4). |
| `push-up` | 81 / 4.051 | `68,4 / 117,8 / 166,2` | `90 / 120 / 150` | `84 / 119 / 155` | **Giữ nguyên `150/90/120`:** ngưỡng `extended 150°` vốn đã được hiệu chỉnh từ video thật nơi góc khuỷu duỗi đạt `152–158°`; chênh lệch `6°` nhỏ hơn nhiều so với MAE khuỷu `16,36°`. |
| `barbell-bench-press` | 34 / 2.078 | `29,4 / 100,3 / 169,8` | `85 / 125 / 160` | `52 / 105 / 158` | **Không áp dụng `flexed 52°`:** `p10 = 29,4°` trên Penn Action do góc quay chéo gây co ngắn hình học 2D ở cánh tay; hạ xuống `52°` sẽ bỏ sót phần lớn rep quay ngang chuẩn. |
| `pull-up` | 26 / 1.917 | `31,8 / 109,2 / 166,2` | `75 / 115 / 155` | `55 / 105 / 155` | **Không áp dụng `flexed 55°`:** tương tự `bench-press`, `p10 = 31,8°` chịu hiệu ứng phối cảnh và MAE góc khuỷu cao (`16,36°`). |

### 2.3. Đề xuất biên dung sai `margin_deg` theo MAE E2 (7 kiểm tra `joint_angle`)

| Bài tập | Mã lỗi | Phép đo | `min_deg` hiện tại | `MAE E2 (°)` | `margin_deg_suggested` |
|---|---|---|---:|---:|---:|
| `barbell-back-squat` | `SQUAT_BACK_ROUNDING` | `angle:shoulder-hip-knee` | 40 | 10,98 | `11` |
| `push-up` | `PUSHUP_HIP_SAG` | `angle:shoulder-hip-ankle` | 160 | 6,27 | `6` |
| `barbell-curl` | `CURL_BODY_SWING` | `angle:shoulder-hip-knee` | 160 | 10,98 | `11` |
| `overhead-press` | `OHP_LUMBAR_ARCH` | `angle:shoulder-hip-knee` | 160 | 10,98 | `11` |
| `romanian-deadlift` | `RDL_KNEE_BEND` | `angle:hip-knee-ankle` | 140 | 13,24 | `13` |
| `pull-up` | `PULLUP_KIPPING` | `angle:shoulder-hip-knee` | 150 | 10,98 | `11` |
| `plank` | `PLANK_HIP_SAG` | `angle:shoulder-hip-ankle` | 160 | 6,27 | `6` |

6 mục vẫn ở **mức C** (chưa có phép đo E2 hay nhãn tương ứng): `barbell-curl.CURL_ELBOW_DRIFT` (`angle:hip-shoulder-elbow`), `conventional-deadlift.DEADLIFT_BAR_DRIFT` (`xalign:wrist-ankle`), `overhead-press.OHP_BAR_FORWARD` (`xalign:wrist-shoulder`), `dumbbell-row.DB_ROW_ROUNDED_BACK` (`tilt:hip-shoulder:horizontal`), `barbell-row.BB_ROW_BODY_ENGLISH` (`tilt:hip-shoulder:horizontal`), và `plank.hold` (chỉ có thông tin giữ tư thế, không có ngưỡng góc).

---

## 3. Phát hiện phương pháp luận quan trọng: Chuẩn hoá xoay thân thẳng đứng trong EC3D

Khi rà soát hai kết quả bất thường ở E6 (`PLANK_HIP_PIKE` đề xuất `89,22°` thay vì `25°`; `GOBLET_TORSO_LEAN` đề xuất `4,43°` thay vì `45°`) và hiện tượng báo lỗi `25/25` chuỗi Plank ở E8, nhóm đã kiểm tra trực tiếp toạ độ 3D gốc trong `gt/ec3d/sequences.jsonl`:

| Lớp trong EC3D | Số chuỗi | Trung vị `Δz` (`shoulder − hip`) | Trung vị `Δxy` (`shoulder − hip`) | Góc nghiêng thân so với phương ngang (`max_tiltH`) | Góc thân `min(shoulder-hip-ankle)` | Góc gối `min(hip-knee-ankle)` |
|---|---:|---:|---:|---:|---:|---:|
| `Plank / correct` | 33 | `0,201` | `0,016` | **88,7°** `[86,6°..90,0°]` | **151,2°** `[143,5°..162,7°]` | 124,3° `[117,8°..131,0°]` |
| `Plank / arched_back` | 30 | `0,191` | `0,020` | **88,6°** `[86,6°..89,8°]` | **154,8°** `[134,4°..167,5°]` | — |
| `Plank / hunch_back` | 40 | `0,197` | `0,018` | **89,1°** `[86,9°..90,0°]` | **131,8°** `[104,0°..151,5°]` | — |
| `SQUAT / correct` | 41 | `0,193` | `0,017` | **89,8°** | — | **56,7°** `[42,2°..76,2°]` |
| `SQUAT / front_bent` | 24 | `0,193` | `0,021` | **90,0°** | — | — (`min_shk = 69,9°`) |
| `SQUAT / not_low_enough` | 21 | — | — | — | — | **92,9°** `[59,7°..107,2°]` |
| `Lunges / correct` | 46 | — | — | — | — | **89,6°** `[73,7°..115,6°]` |
| `Lunges / not_low_enough` | 40 | — | — | — | — | **107,8°** `[83,4°..131,8°]` |

**Kết luận nguyên nhân gốc (không phải lỗi code của Smart Workout):**

1. **EC3D xoay cứng khung xương 3D sao cho véc-tơ thân (`hip → shoulder`) luôn hướng thẳng đứng dọc trục `+z` (`Δz ≈ 0,195`, `Δxy ≈ 0,018`)** cho cả 3 bài tập — kể cả tư thế nằm ngang của Plank và tư thế đổ thân của Squat!
2. Hệ quả trực tiếp: **mọi kiểm tra phụ thuộc trục trọng lực thế giới (`segment_tilt` so với phương ngang/đứng) như `PLANK_HIP_PIKE` và `GOBLET_TORSO_LEAN` đều mất ý nghĩa vật lý trên toạ độ EC3D** (trong video thực tế có phương trọng lực thật, hàm `measure_segment_tilt` của app và worker hoạt động đúng 100%).
3. Với `PLANK_HIP_SAG` (`angle:shoulder-hip-ankle < 160°`): vì góc 3 điểm không dấu luôn nằm trong `[0°, 180°]`, cả gập hông lên (`hunch_back`, trung vị `131,8°`) lẫn võng xuống đều làm giảm góc; đồng thời ngay cả chuỗi `Plank/correct` trong EC3D cũng có trung vị `151,2°` (do tư thế gối hơi chùng `124,3°`), dẫn đến kích hoạt trên toàn bộ chuỗi Plank và `AUC = 0,28`.
4. **Chỉ các góc khớp nội tại bất biến với phép xoay** — cụ thể là `angle:hip-knee-ankle` cho độ sâu Squat (`AUC = 0,97`) và độ sâu Lunge (`AUC = 0,89`) — là hoàn toàn hợp lệ về mặt hình học trên EC3D.

---

## 4. Thử nghiệm đối chứng Cổng 1 (Ablation) và quyết định chốt (Phương án A)

Nhằm thẩm định định lượng trước khi đưa bất kỳ thay đổi nào vào bản phát hành, nhóm đã chạy một thí nghiệm đối chứng (ablation, lưu tại `results/20261212-*-after/`) áp dụng có chọn lọc các đề xuất mức cao nhất từ tập `train`:

- `barbell-back-squat`: `extended_deg: 160 → 162`, `flexed_deg: 90 → 84`, `partial_deg: 130 → 120`.
- `walking-lunge`: `flexed_deg: 100 → 91`.
- Gắn `margin_deg = round(MAE_E2)` (`6°`, `11°`, `13°`) cho toàn bộ 7 check `joint_angle` ở bảng 2.3.

Kết quả kiểm chứng trên 88 chuỗi EC3D test (`Vidit`) và bộ test Frontend (chi tiết bảng so sánh ở [06-rep-form-evaluation.md](06-rep-form-evaluation.md)) cho thấy **3 tác động ngược không thể chấp nhận**:

1. Nâng `extended_deg` của Squat từ `160 → 162` (dựa trên Penn ROM mức B) khiến tỉ lệ đếm đúng rep Squat tụt **−16,1 điểm %** (`51,61% → 35,48%`) do 5 chuỗi Squat của `Vidit` duỗi gối quanh `160–162°`.
2. Siết `flexed_deg` của Lunge từ `100 → 91` (dựa trên ROC của chỉ 3 người train) làm báo nhầm `partial_rom` trên `Vidit` tăng từ 1 → 4 ca (`F1` tụt từ `0,9000 → 0,7826`) — minh chứng điển hình của biến thiên giải phẫu liên cá thể khi `n_train = 3`.
3. Gắn `margin_deg = 11°` (= `1,0 × MAE`) lên `SQUAT_BACK_ROUNDING` (`min_deg = 40°`) kéo ngưỡng kích hoạt xuống `29°`. Khi kết hợp với bộ lọc làm mượt `Median + EMA` và debounce `150 ms`, ngay cả ca gù lưng nặng `25°` kéo dài 400 ms trong kiểm thử tích hợp `PENG-06` cũng bị lọc mất! Điều này chỉ ra rằng **biên `margin_deg = 1,0 × MAE` quá rộng đối với các ngưỡng góc nhỏ (`40°`) khi đã có bộ lọc làm mượt đi trước** — cần nghiên cứu hệ số nhỏ hơn (ví dụ `0,5 × MAE` hoặc hiệu chỉnh đồng thời với bộ lọc).

**Quyết định chính thức tại Cổng 1 (Phương án A):**

- **Giữ nguyên** các ngưỡng đang hoạt động ổn định trong `shared/constants/pose-rules.json` (`rules_sha256 = e9b7aa62...`), không điều chỉnh hậu kiểm dựa trên tập test `Vidit` để tránh rò rỉ dữ liệu (`test-set tuning`).
- **Cập nhật đầy đủ** `shared/constants/pose-rules-provenance.json` với toàn bộ bằng chứng E2 & E6 (`A: 6, B: 20, C: 6`, `reviewed: 12`), bảo toàn 100% kiểm thử tự động (`267/267` test pose Frontend xanh, `standards check` OK 15 bài).
- **Lưu trữ cả hai bộ kết quả** (`20261211-*` gốc và `20261212-*-after` ablation) làm bằng chứng định lượng cho vòng tối ưu tiếp theo.

---

## 5. Nhãn lỗi trong EC3D chưa được bao phủ

Ba nhóm lỗi kỹ thuật trong EC3D thuộc mặt phẳng trán (chính diện) hoặc yêu cầu tọa độ mũi chân nên chưa có check tương ứng trong bộ luật quay nghiêng (`view: "side"`) hiện tại:

| Bài tập EC3D | Nhãn chưa bao phủ | Số chuỗi test (`Vidit`) | Lý do kỹ thuật & hướng mở rộng |
|---|---|---:|---|
| `Lunges` | `knee_passes_toe` | 10 | Cần landmark bàn chân/mũi chân (`foot_index` của BlazePose; COCO-17 của worker không có điểm mũi chân). |
| `SQUAT` | `feet_too_wide` | 5 | Cần góc quay chính diện (`view: "front"`) để đo khoảng cách hai cổ chân so với vai/hông. |
| `SQUAT` | `knees_inward` (knee valgus) | 5 | Kiểu check `knee_valgus` đã được cài đặt sẵn trong engine v2 (cả TS và Py), nhưng yêu cầu cấu hình `view: "front"` hoặc camera 2 góc nhìn. |
