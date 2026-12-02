---
module: ai-pose-calibration
branch: feat/add-ai-pose-calibration
commit_scope: ai-pose-calibration
owner: member3
target: ai-services
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: AI Pose Threshold Calibration & Accuracy Metrics

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Bổ sung công cụ hiệu chỉnh ngưỡng `pose-rules.json` dựa trên dữ liệu thực tế (`python -m app.eval.calibrate`) và chỉ số độ chính xác đếm rep theo nhãn chuẩn (`expected_reps` MAE & tỷ lệ khớp tuyệt đối) vào gói `ai-services/app/eval/`, giúp đội ngũ kiểm chứng và tinh chỉnh các ngưỡng góc bằng video tập thật thay vì ước lượng thủ công. Thuộc chức năng 5 và chức năng 6.

## 2. Phạm vi

Không thêm route API mới, không sửa `shared/constants/pose-rules.json`, không thêm thư viện ngoài. Mọi import `cv2`/`ultralytics`/`torch` (nếu có) PHẢI nằm bên trong hàm để CI nhẹ (`requirements.txt`) vẫn pass 100%.

### 2.1. File thêm / sửa trong `ai-services/`

| File | Hành động | Mô tả |
|---|---|---|
| `ai-services/app/eval/calibrate.py` | Tạo mới | `AngleStats`, `ThresholdSuggestion`, `compute_angle_stats`, `suggest_rep_thresholds`, `render_calibration_markdown`, CLI `python -m app.eval.calibrate` |
| `ai-services/app/eval/report.py` | Mở rộng | Thêm `compute_rep_accuracy(rows)` tính MAE & Exact Match % cho các dòng có `expected_reps is not None`; hiển thị dòng tổng hợp này trong `render_markdown` và `to_json_dict` |
| `ai-services/tests/test_eval_calibrate.py` | Tạo mới | Unit test phủ toàn bộ `ACAL-01`..`ACAL-12` (chạy nhanh không cần `cv2`/`ultralytics`/`torch`) |

### 2.2. Hợp đồng kỹ thuật chi tiết

1. **`compute_angle_stats(angles: Sequence[float]) -> AngleStats | None`**:
   - Lọc chỉ giữ các giá trị hữu hạn trong `[0.0, 180.0]`. Nếu rỗng → trả `None`.
   - Tính bằng `numpy.percentile` (làm tròn 2 chữ số): `count`, `min_deg`, `p5`, `p10`, `p50`, `p90`, `p95`, `max_deg`.
2. **`suggest_rep_thresholds(series_list: Sequence[Sequence[float]], rule: RepRule, margin_deg: float = 5.0) -> ThresholdSuggestion | None`**:
   - Gộp mọi góc hợp lệ từ `series_list`. Yêu cầu tối thiểu `min_samples = 15` mẫu hợp lệ; nếu ít hơn → trả `None`.
   - Tính phân vị thực tế `stats = compute_angle_stats(all_angles)`.
   - Đề xuất ngưỡng an toàn có biên lề `margin_deg` (làm tròn về số nguyên gần nhất, kẹp trong `[0, 180]`):
     - `suggested_flexed = clamp(round(stats.p10 + margin_deg), 5, 170)`
     - `suggested_extended = clamp(round(stats.p90 - margin_deg), 10, 175)`
     - Nếu `suggested_extended - suggested_flexed < 20`: bài chưa đủ biên độ chuyển động trong tập video → trả `None` (tránh gợi ý ngưỡng sai từ clip chỉ đứng nói chuyện như `lunge_cc`).
     - `suggested_partial = round((suggested_flexed + suggested_extended) / 2)`
     - Đảm bảo bất biến `0 <= suggested_flexed < suggested_partial < suggested_extended <= 180`.
   - Tính `delta_flexed = suggested_flexed - rule.flexed_deg`, `delta_extended = suggested_extended - rule.extended_deg`, và `needs_adjustment = abs(delta_flexed) >= 5 or abs(delta_extended) >= 5`.
3. **`compute_rep_accuracy(rows: Sequence[VideoEvalRow]) -> dict[str, float]`** (trong `app/eval/report.py`):
   - Lọc các dòng có `row.expected_reps is not None`.
   - Trả dict gồm `labeled_cases`, `raw_mae`, `stabilized_mae`, `raw_exact_match_pct`, `stabilized_exact_match_pct` (khi `labeled_cases == 0`, các chỉ số bằng `0.0`).
   - `render_markdown(report)` hiển thị thêm dòng tổng hợp độ chính xác so với `expected_reps` nếu `labeled_cases > 0`; `to_json_dict(report)` bổ sung key `"accuracy": compute_rep_accuracy(report.videos)`.
4. **CLI `python -m app.eval.calibrate`**:
   - Tham số: `--datasets-dir` (mặc định `DEFAULT_DATASETS_DIR`), `--margin-deg` (mặc định `5.0`), `--max-frames` (mặc định `0`), `--out-md`, `--out-json`.
   - Đọc `pose-references/manifest.json`, gom các video theo `exercise_slug`, chạy trích xuất góc khớp rep (qua hàm helper có thể mock trong test, import `YOLO` lười bên trong hàm), gọi `suggest_rep_thresholds`, in báo cáo Markdown và tuỳ chọn ghi `--out-md` / `--out-json`.
   - Tuyệt đối **chỉ đọc & gợi ý**, không tự sửa file `shared/constants/pose-rules.json`.

## 3. Ngoài phạm vi

- Không sửa `shared/constants/pose-rules.json` hay bất kỳ file nào ngoài `ai-services/`.
- Không sửa `app/video_worker/` hay file core (`app/core/`, `app/main.py`, `app/contracts.py`).
- Không cài thêm thư viện vào `requirements.txt` hoặc `requirements-ml.txt`.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/coding-standards.md` (§1 ngưỡng file `<= 300` dòng, hàm `<= 40` dòng, `<= 4` tham số, lồng `<= 3`, complexity `<= 10`)
- `ai-services/app/eval/benchmark.py`, `ai-services/app/eval/report.py`, `ai-services/tests/test_eval_utils.py`

## 5. Test cases

Mỗi test gắn `@pytest.mark.tc("<ID>")`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| ACAL-01 | `compute_angle_stats` | Chuỗi góc hợp lệ 100 điểm từ 75° đến 175° kèm vài giá trị ngoài biên (`-5`, `190`, `NaN`) | Lọc bỏ giá trị sai, tính đúng `count`, `min_deg`, `p5`, `p10`, `p50`, `p90`, `p95`, `max_deg` |
| ACAL-02 | `compute_angle_stats` | Chuỗi rỗng hoặc toàn `NaN`/`Inf` | Trả `None` |
| ACAL-03 | `suggest_rep_thresholds` | Video push-up thật đo được góc khuỷu `72°..156°` so với rule cũ quá chặt (`90 / 120 / 160`) | Đề xuất `suggested_extended <= 155`, `needs_adjustment is True`, thỏa `flexed < partial < extended` |
| ACAL-04 | `suggest_rep_thresholds` | Chuỗi video squat đã khớp tốt với rule (`90 / 130 / 160`) | `abs(delta_flexed) < 5`, `abs(delta_extended) < 5`, `needs_adjustment is False` |
| ACAL-05 | `suggest_rep_thresholds` | Dữ liệu thiếu (< 15 mẫu) hoặc người chỉ đứng yên (biên độ `p90 - p10 < 20°`) | Trả `None` (không gợi ý ngưỡng vô nghĩa) |
| ACAL-06 | `suggest_rep_thresholds` | Góc cực biên gần `0°` hoặc `180°` với `margin_deg` lớn | Kẹp an toàn trong `[0, 180]` và luôn đảm bảo `flexed < partial < extended` |
| ACAL-07 | `compute_rep_accuracy` | 4 dòng có `expected_reps` (Raw sai 2/4, lệch tổng 6; Stabilized đúng 3/4, lệch tổng 1) | `labeled_cases == 4`, `raw_mae == 1.5`, `stabilized_mae == 0.25`, `raw_exact_match_pct == 50.0`, `stabilized_exact_match_pct == 75.0` |
| ACAL-08 | `compute_rep_accuracy` | Không có dòng nào có `expected_reps` (`None`) | Trả `labeled_cases == 0` và các giá trị `0.0` (không chia cho 0) |
| ACAL-09 | `render_markdown` & `to_json_dict` | `BenchmarkReport` có cả dòng có và không có `expected_reps` | Markdown hiện bảng + dòng tổng hợp MAE/Exact Match; JSON chứa key `"accuracy"` khớp `compute_rep_accuracy` |
| ACAL-10 | `render_calibration_markdown` | Kết quả gồm 1 bài `needs_adjustment=True`, 1 bài `False`, 1 bài không đủ biên độ (`None`) | Xuất bảng Markdown rõ ràng gồm bài, ngưỡng hiện tại, ngưỡng gợi ý, trạng thái |
| ACAL-11 | `calibrate.main` CLI | Chạy `main(["--datasets-dir", ..., "--out-md", ..., "--out-json", ...])` với hàm trích xuất góc được mock | Trả exit code `0`, ghi đúng file Markdown & JSON, không sửa `pose-rules.json` |
| ACAL-12 | AST lazy-import check | Quét AST toàn bộ file `app/eval/*.py` kể cả `calibrate.py` | Không có import cấp module nào cho `ultralytics`, `torch`, `torchvision`, `cv2` |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

- Mọi hàm trong `calibrate.py` và `report.py` tuân thủ `coding-standards.md` §1 (`<= 300` dòng/file, `<= 40` dòng/hàm, `<= 4` tham số, lồng `<= 3`, complexity `<= 10`).
- Không làm gãy bất kỳ test nào trong `ai-services/tests/test_eval_utils.py` và các test hiện có.
