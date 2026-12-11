---
module: ai-pose-standards-v3
branch: feat/add-pose-standards-v3
commit_scope: ai-pose-standards-v3
owner: member3
target: ai-services
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: Bộ tiêu chuẩn bài tập v3 (nguồn gốc ngưỡng, biên dung sai, hiệu chỉnh E3/E6, thẻ luật)

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Trả lời bằng tài liệu và số liệu hai câu hỏi "bộ tiêu chuẩn cho từng bài tập được dựng thế nào" và "làm sao biết ngưỡng góc là đúng".
Mỗi ngưỡng trong `shared/constants/pose-rules.json` được dựng qua 3 lớp:
1. **Tài liệu sinh cơ học**: định nghĩa kỹ thuật đúng, góc nhìn, pha.
2. **Sai số đo**: sai số góc của model đo được ở module `ai-pose-keypoint-eval` (E2), dùng làm biên dung sai `margin_deg` và để đổi
   "độ thật" sang "độ model đo được".
3. **Dữ liệu có nhãn**: phân bố biên độ (ROM) trên Penn Action train, và ROC trên các lỗi có nhãn của EC3D train (E6).

Module cung cấp:
- file nguồn gốc ngưỡng `shared/constants/pose-rules-provenance.json` (C6) kèm validator và kiểm độ phủ;
- trường tuỳ chọn `margin_deg` cho luật (parse và áp dụng trong engine Python, để worker khớp app);
- adapter EC3D an toàn;
- mô phỏng góc đặt camera (E3, căn cứ cho ngưỡng góc quay nghiêng của app);
- công cụ hiệu chỉnh ngưỡng (E6) xuất bảng đề xuất cho nhóm duyệt;
- bộ sinh "thẻ luật" cho tài liệu bảo vệ.

Module **không** đổi giá trị ngưỡng nào trong `pose-rules.json`: nhóm duyệt đề xuất rồi module `fe-pose-rules-v3` mới áp. Thuộc chức
năng 5 và 6. Không thêm route API.

## 2. Phạm vi

Package mới `ai-services/app/eval/standards/` cộng sửa có kiểm soát trong `app/video_worker/` (§2.4). Dùng lại `app/eval/pose_data/`
(C1, C2, lỗi, `paths`), `app/eval/pose_accuracy/` (`angles`, `stats`, `metrics_schema`), `app/eval/calibrate.py`,
`app/video_worker/geometry.py`, `rules.py`, `rules_schema.py`. Không import thư viện nặng ở cấp module.

### 2.1. File thêm / sửa

| File | Hành động | Mô tả |
|---|---|---|
| `ai-services/app/eval/standards/__init__.py`, `__main__.py`, `cli.py` | Tạo | Package và CLI (§2.9) |
| `ai-services/app/eval/standards/ec3d.py` | Tạo | Adapter EC3D an toàn (§2.2) |
| `ai-services/app/eval/standards/maps/ec3d.json` | Tạo | Bản đồ khớp, nhãn, chia người tập của EC3D, nội dung đúng §2.2 |
| `ai-services/app/eval/standards/provenance.py` | Tạo | Model, validator, kiểm độ phủ C6 (§2.3) |
| `ai-services/app/eval/standards/provenance_init.py` | Tạo | Sinh và cập nhật file provenance (§2.3) |
| `ai-services/app/eval/standards/projection.py` | Tạo | Khung thân, xoay yaw/pitch, chiếu 2D, góc 3D (§2.5) |
| `ai-services/app/eval/standards/yaw_sim.py` | Tạo | E3 (§2.5) |
| `ai-services/app/eval/standards/roc.py` | Tạo | AUC, ngưỡng Youden và F1 (§2.6) |
| `ai-services/app/eval/standards/calibration_v3.py` | Tạo | E6: ROM, ROC, ánh xạ, bảng đề xuất (§2.6) |
| `ai-services/app/eval/standards/rule_cards.py` | Tạo | Thẻ luật Markdown (§2.7) |
| `ai-services/app/video_worker/margin.py` | Tạo | Cổng `margin_deg` dạng hàm thuần (§2.4) |
| `ai-services/app/video_worker/rules_schema.py` | Sửa | `FormCheck.margin_deg`, parse và kiểm (§2.4) |
| `ai-services/app/video_worker/form_check.py` | Sửa | `evaluate_checks`, `check_pose` nhận `active_codes` (§2.4) |
| `ai-services/app/video_worker/analyzer.py` | Sửa | Giữ trạng thái vi phạm theo mã lỗi giữa các khung (§2.4) |
| `shared/constants/pose-rules-provenance.json` | Tạo | Sinh bằng `init-provenance` từ file luật thật và `literature.json` (§2.3), rồi commit |
| `shared/eval-contracts/margin-cases.v1.json` | Tạo | Nội dung đúng §2.4 |
| `ai-services/tests/test_standards_*.py` | Tạo | Test `PSTD-01`..`PSTD-12` |
| `ai-services/README.md` | Sửa | Mục "Bộ tiêu chuẩn bài tập v3": các lệnh §2.9 |

### 2.2. Adapter EC3D (`ec3d.py`, `maps/ec3d.json`)

EC3D (Zhao et al., ACCV 2022) phát hành `data_3D.pickle`: một dict `{"labels": ndarray (N, 5) chuỗi, "poses": ndarray (N, 3, 25)
float64}`. Mỗi dòng là một khung; cột nhãn lần lượt là `act` (`SQUAT`, `Lunges`, `Plank`), `sub` (tên người tập), `lab` (mã nhãn),
`rep` (số thứ tự rep), `frame` (chỉ số khung). Mỗi chuỗi `(act, sub, lab, rep)` là đúng một rep.

- **Nạp an toàn:** `RestrictedUnpickler` chỉ cho phép đúng 3 global `numpy.core.multiarray._reconstruct`, `numpy.ndarray`,
  `numpy.dtype`. Global khác → `UnsafePickleError(ValueError)` trước khi thực thi bất cứ gì. `inspect_pickle(path)` liệt kê global
  bằng `pickletools.genops` (không nạp).
- `load_ec3d(path: Path, mapping: Ec3dMap) -> list[Sequence3D]`: gom khung theo `(act, sub, lab, rep)`, sắp theo `frame` (số nguyên).
  `Sequence3D = {sequence_id: "ec3d:<act>:<sub>:<lab>:<rep>", act, exercise_slug, subject_id, label, label_name, split, fps,
  joints3d: ndarray (T, 12, 3)}`. Chuỗi có nhãn trong `excluded` bị bỏ.
- Bản đồ khớp và nhãn đọc từ `maps/ec3d.json`; thiếu file hay thiếu khoá → `EvalConfigError`, không đoán. Nội dung file (agent ghi
  nguyên văn, chỉ được đổi khoảng trắng):

```json
{
  "joint_layout": "openpose_body25",
  "sw12_index": [5, 2, 6, 3, 7, 4, 12, 9, 13, 10, 14, 11],
  "up_axis": 2,
  "fps": 30,
  "labels": {"1": "correct", "2": "feet_too_wide", "3": "knees_inward", "4": "not_low_enough", "5": "front_bent",
             "6": "knee_passes_toe", "7": "arched_back", "8": "hunch_back"},
  "excluded_labels": ["10"],
  "exercise_slug": {"SQUAT": "barbell-back-squat", "Lunges": "walking-lunge", "Plank": "plank"},
  "split": {"train": ["Hugues", "Isinsu", "Sena"], "test": ["Vidit"]}
}
```

### 2.3. C6: nguồn gốc ngưỡng (`provenance.py`, `provenance_init.py`)

**File `shared/constants/pose-rules-provenance.json`:**

```text
{ version: 1,
  rules_sha256: SHA-256 hex thường của BYTES THÔ file pose-rules.json,
  references: { <ref_id>: { title: str, authors: str|null, year: int|null, venue: str|null,
                            url: str|null, doi: str|null, accessed: "YYYY-MM-DD" } },
  exercises: { <slug>: { view: "side"|"front",
    items: { "rep"|"hold"|<MISTAKE_CODE>: {
      measurement: str (mã phép đo của ai-pose-keypoint-eval §2.5, vd "angle:hip-knee-ankle"),
      angle_definition: str (tiếng Việt),
      phases: [str],
      threshold_fields: [str] (tên field ngưỡng trong luật, vd ["extended_deg","flexed_deg","partial_deg"] hoặc ["min_deg"]),
      literature: [ { ref_id, claim, locator } ] (ít nhất 1),
      evidence_level: "A"|"B"|"C",
      calibration: null | { dataset, split, n_videos, n_samples, method: "rom_percentile"|"roc_youden"|"roc_f1",
                            auc: số|null, auc_ci95: [lo, hi]|null, threshold_true_deg: số|null,
                            threshold_measured_deg: số|null, run_id },
      measurement_error: null | { model_id, dataset, mae_deg, loa_deg: [lo, hi], run_id },
      margin_deg_suggested: số trong [0, 20] | null,
      status: "draft"|"reviewed" } } } } }
```

- **Item cần có:** mỗi bài có `rep` (bài đếm rep) hoặc `hold` (bài isometric), một item cho mỗi `mistake_code` trong `checks`, và một
  item cho `rep.partial_mistake_code` nếu có. Không có item thừa.
- **Mức bằng chứng tính tự động, không nhập tay:**
  - A: có `literature` và `calibration` với `method` là `roc_*`, `n_samples > 0`;
  - B: có `literature` và (`measurement_error` hoặc `calibration.method = "rom_percentile"`);
  - C: chỉ có `literature`.
- `parse_provenance(obj) -> Provenance` kiểm mọi quy tắc trên. Lỗi → `EvalContractError` đúng `path`: slug không có trong luật; mã lỗi
  không có trong luật; mức ngoài A/B/C hay không khớp quy tắc; `ref_id` không có trong `references`; ngày sai ISO; `auc` ngoài [0, 1];
  CI có `lo > hi`.
- `check_coverage(provenance, rules, rules_bytes) -> list[str]` trả danh sách thiếu sót: item thiếu, item thừa, `rules_sha256` lệch.
- **`literature.json`** (`docs/research/pose-accuracy/sources/literature.json`, do người viết sẵn):
  `{version: 1, references: {<ref_id>: …như trên}, items: {<slug>: {<item_key>: {angle_definition: str,
  literature: [{ref_id, claim, locator}]}}}}`. File không có thì bỏ qua.
- **`init_provenance(rules, rules_bytes, literature, existing, accessed) -> dict`** (gom tham số vào dataclass):
  - `measurement`, `phases`, `threshold_fields`, `rules_sha256` luôn tính lại từ luật;
  - `angle_definition`, `literature` lấy theo thứ tự ưu tiên: `literature.json` → bản cũ (`existing`) → tự dựng từ field `source`
    của bài. Tự dựng nghĩa là mỗi URL (`https?://…`, bỏ dấu câu cuối) thành một tham chiếu `src-<slug>-<n>` với `title` là
    `"Nguồn ghi trong pose-rules.json"`, `url` là URL đó, và một mục `literature` có `claim = "Nguồn ghi trong field source của luật"`.
    **Không bịa nguồn**;
  - `calibration`, `measurement_error`, `margin_deg_suggested`, `status` giữ bản cũ nếu có, không thì `null`, `null`, `null`, `"draft"`;
  - `evidence_level` tính lại theo quy tắc trên;
  - JSON ghi `ensure_ascii=False`, `indent=2`, khoá sắp xếp, kết thúc bằng một dòng mới. Chạy lại không đổi gì thì file giống từng byte.

### 2.4. `margin_deg` trong engine Python

- `FormCheck` thêm `margin_deg: float | None = None`. Parse: chỉ hợp lệ với `joint_angle` và `segment_tilt`, là số trong [0, 20]
  (bool không tính là số). Sai kiểu, ngoài khoảng, hoặc xuất hiện trên `x_alignment`/`knee_valgus` → `PoseRulesError` đúng `path`
  (vd `exercises.plank.checks[0].margin_deg`). Không có field → `None`. `rules_schema.py` sau khi sửa vẫn ≤ 300 dòng.
- **Câu chữ bắt buộc (giống hệt bản TypeScript của module `fe-pose-engine-v3`):** khi check đang **không** vi phạm, chỉ vào vi phạm
  nếu vượt ngưỡng quá `margin_deg` (`v < min − m` hoặc `v > max + m`); khi đang vi phạm, thoát khi giá trị quay về trong ngưỡng gốc
  (`min ≤ v ≤ max`); khung không chấm được check đó (ngoài pha **hoặc** thiếu khớp nên không đo được) thì trạng thái về "không vi phạm".
  Trạng thái lưu theo `mistake_code`, mỗi phiên (mỗi `PoseAnalyzer`) một bộ. Cổng margin đặt **trước** bước debounce.
  `margin_deg` `None` hoặc 0 thì kết quả từng khung giống hệt hiện nay.
- `margin.py`: `is_violation(check: FormCheck, value: float, was_active: bool) -> bool` cài đúng câu chữ trên.
- `form_check.evaluate_checks(..., active_codes: frozenset[str] = frozenset())` và `check_pose(..., active_codes=frozenset())` dùng
  `margin.is_violation` (code có trong `active_codes` thì coi là đang vi phạm).
- `analyzer.PoseAnalyzer` giữ `self._active_codes`: sau mỗi khung được chấm, gán bằng tập mã lỗi của các vi phạm **thô** (trước debounce)
  của khung đó; khung không được chấm (không có người, ngoài rep) thì gán tập rỗng.
- File `shared/eval-contracts/margin-cases.v1.json` (agent ghi nguyên văn, chỉ được đổi khoảng trắng). Cả pytest (PSTD-06) và jest
  (PENG-02, PENG-03) đọc chung file này. Bước có `value: null` nghĩa là không đo được; `in_phase: false` nghĩa là ngoài pha:

```json
{
  "schema": "sw-margin-cases/v1",
  "cases": [
    {"id": "min-enter-beyond-margin",
     "check": {"type": "joint_angle", "min_deg": 160, "max_deg": null, "margin_deg": 5},
     "steps": [{"value": 158, "in_phase": true, "expect_violation": false},
               {"value": 154, "in_phase": true, "expect_violation": true},
               {"value": 158, "in_phase": true, "expect_violation": true},
               {"value": 161, "in_phase": true, "expect_violation": false}]},
    {"id": "max-tilt-reset-out-of-phase",
     "check": {"type": "segment_tilt", "min_deg": null, "max_deg": 25, "margin_deg": 5},
     "steps": [{"value": 29, "in_phase": true, "expect_violation": false},
               {"value": 31, "in_phase": true, "expect_violation": true},
               {"value": 31, "in_phase": false, "expect_violation": false},
               {"value": 27, "in_phase": true, "expect_violation": false}]},
    {"id": "missing-joints-reset",
     "check": {"type": "joint_angle", "min_deg": 160, "max_deg": null, "margin_deg": 5},
     "steps": [{"value": 150, "in_phase": true, "expect_violation": true},
               {"value": null, "in_phase": true, "expect_violation": false},
               {"value": 158, "in_phase": true, "expect_violation": false}]},
    {"id": "zero-margin-equals-plain-threshold",
     "check": {"type": "joint_angle", "min_deg": 160, "max_deg": null, "margin_deg": 0},
     "steps": [{"value": 159, "in_phase": true, "expect_violation": true},
               {"value": 160, "in_phase": true, "expect_violation": false}]},
    {"id": "max-angle-hysteresis",
     "check": {"type": "joint_angle", "min_deg": null, "max_deg": 120, "margin_deg": 10},
     "steps": [{"value": 125, "in_phase": true, "expect_violation": false},
               {"value": 131, "in_phase": true, "expect_violation": true},
               {"value": 121, "in_phase": true, "expect_violation": true},
               {"value": 119, "in_phase": true, "expect_violation": false}]}
  ]
}
```

### 2.5. E3: mô phỏng góc đặt camera (`projection.py`, `yaw_sim.py`)

Mục đích: biết lệch khỏi góc quay nghiêng bao nhiêu độ thì góc 2D app đo còn sai trong giới hạn chấp nhận được, và tỉ lệ khung hình
tương ứng, làm căn cứ cho `SIDE_VIEW_MAX_RATIO = 0.55` của app (`frontend/src/screens/ai-trainer/framing.ts`).

- **Khung thân** mỗi khung hình 3D:
  - `up` là trục `up_axis` của bản đồ;
  - `lateral` là vector hông trái − hông phải chiếu lên mặt phẳng ngang rồi chuẩn hoá;
  - `forward = up × lateral`.
- **Camera:** hướng nhìn `d(yaw, pitch)`. `yaw = 0` là nhìn dọc theo `lateral` (quay nghiêng thuần); `yaw = 90°` là nhìn dọc theo
  `forward` (chính diện); `pitch` nghiêng camera xuống dưới. Chiếu trực giao lên mặt phẳng vuông góc `d`:
  - `r = normalize(d × up)`, `s = r × d`;
  - `x = p·r`, `y = −(p·s)` (trục y ảnh hướng xuống).
  Có thêm tuỳ chọn phối cảnh: tiêu cự `f`, khoảng cách `D` tính từ tâm hông.
- **Góc thật:** góc 3D giữa hai vector (khớp 3 điểm); độ nghiêng 3D của đoạn so với `up` (`vertical`) hoặc mặt phẳng ngang (`horizontal`).
- **Góc 2D:** đổi điểm chiếu thành mảng COCO17 (điểm tin cậy 1.0) rồi gọi đúng `geometry.measure_joint`, `measure_segment_tilt`.
  Các phép đo: `angle:hip-knee-ankle`, `angle:shoulder-hip-knee`, `angle:shoulder-elbow-wrist`, `angle:shoulder-hip-ankle`,
  `tilt:hip-shoulder:vertical`, `tilt:hip-shoulder:horizontal`.
- **Tỉ lệ khung hình:** giống hệt `framing.ts:isWrongAngle`: khoảng cách 2D hai vai chia độ dài thân 2D; độ dài thân là trung bình
  khoảng cách vai–hông cùng bên của hai bên, bỏ bên có độ dài 0.
- `run_yaw_sim(sequences, yaws, pitches) -> YawSimResult`: theo từng `(yaw, pitch, phép đo)` có trung vị và p95 của `|2D − 3D|`, `n`;
  theo từng `(yaw, pitch)` có trung vị, p5, p95 của tỉ lệ.
- `max_yaw_for_error(result, max_err, pitch) -> int | None`: yaw lớn nhất mà p95 sai số của **mọi** phép đo còn ≤ `max_err`.
- Xuất `yaw_sim.csv`, `ratio.csv`, `yaw_sim.md`. `yaw_sim.md` nêu yaw tối đa cho sai số 5° và 10°, tỉ lệ trung vị tại yaw đó, và so
  sánh với 0.55. Thứ tự dòng cố định nên file tất định.
- Dữ liệu: các chuỗi `correct` của EC3D (mọi người tập). Có thêm khung xương squat tổng hợp dựng sẵn trong code để chạy khi chưa có EC3D.

### 2.6. E6: hiệu chỉnh ngưỡng (`roc.py`, `calibration_v3.py`)

- **`roc.py`:**
  - `auc(pos, neg)` theo thống kê Mann–Whitney (giá trị hoà tính 0,5);
  - `best_threshold(pos, neg, direction, criterion)`: `direction ∈ {"greater", "less"}` là chiều dương; `criterion ∈ {"youden", "f1"}`;
    ngưỡng ứng viên là các giá trị quan sát; hoà thì chọn ngưỡng nhỏ nhất.
  - Trả về `{auc, threshold, tpr, fpr, precision, recall, f1, n_pos, n_neg}`.
- **ROM** (`rom_percentile`), trên GT Penn Action train (C2) với `view == "side"`, theo từng video: chuỗi góc của phép đo rep của bài
  (geometry trên GT, điểm tin cậy `v = 2` → 1.0). Đề xuất bằng `calibrate.suggest_rep_thresholds(series_list, rule.rep, margin_deg)`.
  Cặp `action → bài` theo `PENN_ACTION_TO_SLUG`. Kết quả tính bằng **độ thật**.
- **ROC** (`roc_youden`, `roc_f1`), trên EC3D train sau khi chiếu nghiêng (`yaw = 0`, `pitch = 0`, §2.5). Mỗi chuỗi (một rep) cho một
  đặc trưng; dương là chuỗi có nhãn lỗi, âm là chuỗi `correct` cùng bài. Bảng `ROC_TASKS`:

| Bài EC3D | Nhãn dương | Item luật | Đặc trưng mỗi chuỗi | Chiều dương |
|---|---|---|---|---|
| SQUAT | `not_low_enough` | `barbell-back-squat` / `SQUAT_SHALLOW_DEPTH` | min góc `angle:hip-knee-ankle` | `greater` |
| SQUAT | `front_bent` | `barbell-back-squat` / `SQUAT_BACK_ROUNDING` | min góc `angle:shoulder-hip-knee` | `less` |
| SQUAT | `front_bent` | `goblet-squat` / `GOBLET_TORSO_LEAN` | max `tilt:hip-shoulder:vertical` | `greater` |
| Lunges | `not_low_enough` | `walking-lunge` / `rep` | min của góc gối nhỏ hơn hai bên | `greater` |
| Plank | `arched_back` | `plank` / `PLANK_HIP_SAG` | min góc `angle:shoulder-hip-ankle` | `less` |
| Plank | `hunch_back` | `plank` / `PLANK_HIP_PIKE` (gần đúng) | max `tilt:shoulder-hip:horizontal` (đúng đoạn `segment` của luật) | `greater` |

  `feet_too_wide`, `knees_inward`, `knee_passes_toe` không có check góc nghiêng tương ứng → ghi `uncovered` trong bảng đề xuất.
  CI 95% của AUC bootstrap theo người tập (`stats.bootstrap_ci`, cụm = `subject_id`). Tập test (người `Vidit`) **không** được dùng ở
  đây; nó dành cho E8 của module `ai-pose-rep-form-eval`.
- **Ánh xạ độ thật → độ đo:** dùng `angles[].fit` của phép đo tương ứng trong C7 (`--metrics`, kết quả BlazePose Full, điều kiện
  `clean`): `measured = round_half_up(slope · true + intercept)`. Không có fit hoặc `insufficient` → `unmapped`.
- `margin_deg_suggested = round_half_up(mae)` của phép đo đó trong C7, kẹp [0, 20]; không có → null.
- **Bảng đề xuất `proposals.json`** (`sw-proposals/v1`): `{schema, rules_sha256, metrics_model_id, items[{exercise_slug, item_key,
  measurement, field, current_value, rom: {...} | null, roc: {...} | null, mapped_measured | null, margin_deg_suggested | null,
  evidence_level_suggested, notes[]}]}`. Kèm `proposals.md`: bảng tiếng Việt cho nhóm duyệt, mỗi dòng một field ngưỡng.
- Tuỳ chọn `--update-provenance` ghi `calibration`, `measurement_error`, `margin_deg_suggested` vào file provenance (không đổi `status`).
- **Không** ghi gì vào `pose-rules.json`.

### 2.7. Thẻ luật (`rule_cards.py`)

`render_rule_cards(rules, provenance, proposals | None) -> str` sinh Markdown tiếng Việt cho `05-exercise-standards.md`:
- phần đầu: phương pháp 3 lớp ở §1 và ma trận mức bằng chứng (15 bài × item → A/B/C);
- mỗi bài một thẻ theo thứ tự slug: góc nhìn; bảng item gồm field, giá trị hiện tại, giá trị đề xuất, định nghĩa góc, tài liệu (claim
  kèm `ref_id`), bằng chứng dữ liệu (ROM, AUC và CI, MAE), mức, trạng thái;
- cuối cùng là danh sách tài liệu tham khảo.

Thiếu số liệu thì ghi "chưa có số liệu". Tất định: chạy hai lần giống từng byte.

### 2.8. Phạm vi sửa `app/video_worker/`

Chỉ những thay đổi ở §2.4. Không đổi chữ ký công khai khác, không đổi hành vi khi luật không có `margin_deg`. Các test AVW, APRV,
robustness, ACAL có sẵn phải pass nguyên vẹn.

### 2.9. CLI (`python -m app.eval.standards`)

Chạy từ `ai-services/`, in bằng `sys.stdout.write`. Mã thoát `0` thành công, `1` kiểm tra thất bại, `2` lỗi cấu hình hoặc dữ liệu
không an toàn.

| Lệnh | Việc |
|---|---|
| `inspect-ec3d --raw <pickle>` | In danh sách global (không nạp); nếu chỉ có 3 global hợp lệ thì in thêm số chuỗi theo bài, nhãn, người tập |
| `convert-ec3d --raw <pickle> [--data-dir]` | Ghi `gt/ec3d/sequences.jsonl`, mỗi dòng một `Sequence3D` (mảng thành list) |
| `init-provenance [--literature <file>] [--accessed YYYY-MM-DD]` | Sinh hoặc cập nhật `shared/constants/pose-rules-provenance.json` theo §2.3 |
| `check` | `parse_provenance` + `check_coverage`; có thiếu sót → in danh sách, exit `1` |
| `yaw-sim (--sequences <jsonl> \| --synthetic) --yaw 0:90:5 --pitch 0,15,30 --max-err 5,10 --out <dir>` | E3 |
| `calibrate --penn-train <jsonl> --ec3d <jsonl> --metrics <metrics.json> --out <dir> [--update-provenance]` | E6 |
| `cards [--proposals <json>] --out <file .md>` | Thẻ luật |

## 3. Ngoài phạm vi

- Không đổi giá trị ngưỡng, không thêm hay bớt check trong `pose-rules.json` (module `fe-pose-rules-v3` áp sau khi nhóm duyệt).
- Không thêm mã lỗi mới (cần seed/migration backend), không thêm check góc chính diện; lỗi lunge, valgus ghi "chưa bao phủ".
- Không sửa engine TypeScript của app (module `fe-pose-engine-v3`), không sửa debounce hay mã partial của worker.
- Không tải dữ liệu; không commit dữ liệu hay file sinh từ dữ liệu thật, trừ file provenance sinh từ luật và `literature.json`.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/features/ai-pose-eval-data.md` §2, `docs/features/ai-pose-keypoint-eval.md` §2.5, §2.6, §2.9.
- `docs/architecture/06-ai-contracts.md` §3.3 (luật dùng chung giữa app và worker), `docs/guides/coding-standards.md` (toàn bộ),
  `ai-services/README.md`.
- `ai-services/app/video_worker/rules_schema.py`, `form_check.py`, `analyzer.py`, `geometry.py`; `ai-services/app/eval/calibrate.py`;
  `shared/constants/pose-rules.json`; `frontend/src/screens/ai-trainer/framing.ts` (chỉ đọc `isWrongAngle`, `torsoHeightOf`).

## 5. Test cases

Mỗi test gắn `@pytest.mark.tc("<ID>")`. Không mạng, không dữ liệu thật. File pickle chỉ được tạo trong thư mục tạm của test
(`*.pkl` bị gitignore).

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| PSTD-01 | `ec3d` | Pickle tổng hợp tạo trong test (nhãn và tư thế numpy, 4 người, có nhãn `10`, khung lộn thứ tự); pickle có `os.system`; bản đồ thiếu `sw12_index` | Nạp đúng số chuỗi, `joints3d` dạng `(T, 12, 3)` theo `sw12_index`, khung sắp theo `frame`, chuỗi nhãn `10` bị bỏ, người `Vidit` thuộc `test`; pickle độc → `UnsafePickleError` và lệnh hệ thống không chạy; thiếu khoá → `EvalConfigError` |
| PSTD-02 | `parse_provenance` | Lần lượt: slug lạ, mã lỗi không có trong luật, mức `D`, mức `A` thiếu calibration, `ref_id` không có, `accessed = "11/12/2026"`, `auc = 1.2`, CI đảo, `literature` rỗng | Mỗi ca → `EvalContractError` có `path` đúng chỗ |
| PSTD-03 | File provenance thật | Đọc `shared/constants/pose-rules-provenance.json` và `pose-rules.json` thật | Hợp lệ; `check_coverage` rỗng: mọi bài có `rep`/`hold`, mọi mã lỗi và mã partial có item, không item thừa; `rules_sha256` bằng SHA-256 của bytes thô file luật |
| PSTD-04 | `init_provenance` | Luật giả có `source` chứa 2 URL; chạy lần 1; sửa tay `status` một item; chạy lần 2 với `literature.json` giả cho một item | Lần 1: item tự dựng đúng 2 tham chiếu `src-…`, mức C; lần 2: giữ `status` đã sửa, item có trong `literature.json` lấy đúng tài liệu và định nghĩa góc; chạy lần 3 không đổi gì → file giống từng byte |
| PSTD-05 | `rules_schema` (`margin_deg`) | `margin_deg` 0, 5, 20 trên `joint_angle` và `segment_tilt`; rồi −1, 21, `true`, `"5"`, và đặt trên `x_alignment`, `knee_valgus` | Hợp lệ → `FormCheck.margin_deg` đúng giá trị; sai → `PoseRulesError` đúng `path`; luật không có field → `None`; AVW-01 và APRV-01 vẫn pass |
| PSTD-06 | `margin.is_violation`, `PoseAnalyzer` | Chạy mọi ca trong `shared/eval-contracts/margin-cases.v1.json`; rồi một chuỗi tư thế squat qua `PoseAnalyzer` với luật có và không có `margin_deg` | Mọi bước cho đúng `expect_violation`; với `margin_deg` bằng 0 hoặc không có, kết quả phân tích giống hệt bản trước khi sửa; với margin, khung sát ngưỡng không bị tính lỗi |
| PSTD-07 | `projection` | Khung xương nằm trọn trong mặt phẳng dọc (sagittal); xoay yaw 0–90° | `yaw = 0` → góc 2D bằng góc 3D (±0.01°) với mọi phép đo; phép xoay giữ nguyên độ dài xương 3D; `yaw = 90°` có sai số góc gối khác 0 |
| PSTD-08 | `yaw_sim` | Khung xương tổng hợp; yaw 0:90:10, pitch 0 | Tỉ lệ vai/thân tăng đơn điệu theo yaw và khớp công thức `framing.ts` tính tay trên 2 ca; `max_yaw_for_error` đúng trên kết quả dựng sẵn; hai lần chạy cho CSV/MD giống từng byte |
| PSTD-09 | `roc` | pos [3, 4, 5], neg [1, 2, 3.5] chiều `greater`; dữ liệu có hoà; dữ liệu chiều `less` | AUC 0.8889; giá trị hoà tính 0,5; ngưỡng Youden và F1 đúng như tính tay ở cả hai chiều |
| PSTD-10 | `calibration_v3` | GT Penn train tổng hợp (2 video squat quay nghiêng); EC3D tổng hợp; C7 giả có fit `slope 0.9`, `intercept 5` | `suggest_rep_thresholds` được gọi với chuỗi góc theo video (spy); ánh xạ độ thật → độ đo đúng công thức; phép đo không có fit → `unmapped`; dữ liệu test của EC3D không được dùng; `proposals.json` hợp lệ; bytes của `pose-rules.json` không đổi |
| PSTD-11 | `rule_cards` | Luật thật + provenance tổng hợp + proposals tổng hợp có chỗ thiếu số liệu | Có đủ 15 thẻ theo slug và ma trận mức bằng chứng; chỗ thiếu ghi "chưa có số liệu"; hai lần chạy giống từng byte |
| PSTD-12 | CLI, AST, test cũ | `check` trên provenance thiếu một item; quét AST `app/eval/standards/*.py`; chạy lại bộ test có sẵn | `check` exit `1` và liệt kê item thiếu; không import `cv2`, `ultralytics`, `torch`, `mediapipe`, `matplotlib`, `scipy` ở cấp module; test AVW, APRV, robustness, ACAL vẫn pass |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

1. **Định dạng EC3D** (trinh sát ngày 11/12/2026 trên `data_3D.pickle`, SHA-256 `a05c8b4f…bbdf`; đối chiếu bài báo
   <https://arxiv.org/abs/2208.03257>):
   - pickle chỉ cần 3 global numpy ở §2.2;
   - 29.789 khung, 371 chuỗi, mỗi chuỗi 24–208 khung; bố cục 25 khớp là OpenPose BODY_25 (xương hai bên đối xứng, vai trái nằm phía
     +x so với vai phải); trục z hướng lên; toạ độ đã được tác giả căn giữa ở hông và chuẩn hoá độ dài xương, nên đơn vị không có ý nghĩa
     nhưng góc thì có;
   - fps 30 theo bài báo;
   - nhãn đánh số chung cho cả 3 bài như bảng ở §2.2: suy ra từ thứ tự lớp trong Table 1 của bài báo, khớp đúng tập nhãn từng bài trong
     file; nhãn `10` (9 chuỗi squat) không có trong bài báo nên bị loại;
   - người tập `Vidit` (88 chuỗi, khớp cột "Subject 4" của bài báo) là tập test, đúng cách chia 3 người train / 1 người test của bài báo.
2. `walking-lunge` chỉ dùng cho ngưỡng rep (ROM/ROC độ sâu); bài này không có check lỗi form trong đợt này.
3. `PLANK_HIP_PIKE` ↔ `hunch_back` là ánh xạ gần đúng (gù lưng thường đi kèm hông cao). Bảng đề xuất và thẻ luật PHẢI ghi rõ là gần đúng.
4. `literature.json` do Claude phiên chính viết trước khi chạy module này, với trích dẫn đã kiểm chứng. Agent chỉ đọc file, không thêm
   nguồn. Chưa có file thì `init-provenance` vẫn chạy (mọi item mức C từ field `source`).
5. Agent PHẢI chạy `python -m app.eval.standards init-provenance --accessed 2026-12-13` rồi `check` trên repo và commit
   `shared/constants/pose-rules-provenance.json`. Không cần dữ liệu ngoài, nên PSTD-03 kiểm được trên file thật.
6. Lệnh thủ công sau khi merge (người chạy, có dữ liệu): `convert-ec3d`, `yaw-sim`, `calibrate --update-provenance`, `cards`. Nhóm duyệt
   `proposals.md`, rồi bảng đã duyệt được chép vào spec `fe-pose-rules-v3`.
7. Mọi hàm theo `coding-standards.md` §1. Không làm gãy test có sẵn.
