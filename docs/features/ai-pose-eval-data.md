---
module: ai-pose-eval-data
branch: feat/add-pose-eval-data
commit_scope: ai-pose-eval-data
owner: member3
target: ai-services
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: yes
---

# Module: Dữ liệu công khai cho đánh giá tư thế (registry, adapter, contract)

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module đầu tiên của đợt "Chỉnh tư thế v3": đánh giá độ chính xác của mô hình xác định khớp và dựng bộ tiêu chuẩn bài tập bằng
**dữ liệu công khai**. Module này đưa hai bộ dữ liệu có nhãn khớp 2D là Penn Action và COCO val2017 về **một định dạng ground
truth (GT) chung**, cùng:
- bộ khớp chuẩn 12 điểm dùng chung cho mọi model;
- registry dữ liệu có checksum và bộ giải nén an toàn;
- validator cho hai định dạng chuỗi landmark và kết quả replay mà các module sau dùng.

Thuộc chức năng 5 (AI chỉnh tư thế) và chức năng 6 (đếm rep). Không thêm route API, không chạy model.

## 2. Phạm vi

Toàn bộ code nằm trong package mới `ai-services/app/eval/pose_data/`. Không import `scipy`, `cv2`, `ultralytics`, `torch`,
`mediapipe`, `matplotlib` ở cấp module; `scipy` chỉ được import bên trong hàm đọc file `.mat`. Agent không có mạng và không có
dữ liệu thật: mọi test dùng fixture tổng hợp, còn chạy trên dữ liệu thật là bước thủ công (mục 6).

### 2.1. File thêm / sửa

| File | Hành động | Mô tả |
|---|---|---|
| `ai-services/app/eval/pose_data/__init__.py` | Tạo | Docstring package, không import nặng |
| `ai-services/app/eval/pose_data/errors.py` | Tạo | `EvalContractError`, `EvalConfigError`, `EvalDependencyError`, `ArchiveSecurityError` (§2.2) |
| `ai-services/app/eval/pose_data/joints.py` | Tạo | Bộ khớp SW12 và ánh xạ (C1, §2.3) |
| `ai-services/app/eval/pose_data/records.py` | Tạo | Bản ghi GT (C2, §2.4), đọc/ghi JSONL |
| `ai-services/app/eval/pose_data/registry.py` | Tạo | Đọc `datasets/public/manifest.json`, `sha256_file`, `verify_dataset` (§2.7) |
| `ai-services/app/eval/pose_data/archive.py` | Tạo | `safe_extract` (§2.8) |
| `ai-services/app/eval/pose_data/paths.py` | Tạo | `resolve_data_dir` và bố cục thư mục dữ liệu (§2.9) |
| `ai-services/app/eval/pose_data/penn.py` | Tạo | Adapter Penn Action (§2.5) |
| `ai-services/app/eval/pose_data/coco.py` | Tạo | Adapter COCO val2017 (§2.6) |
| `ai-services/app/eval/pose_data/sampling.py` | Tạo | `sample_frames`, `split_videos` (§2.10) |
| `ai-services/app/eval/pose_data/sequences.py` | Tạo | Validator chuỗi landmark (C4) và kết quả replay (C5), `write_sequence` (§2.11) |
| `ai-services/app/eval/pose_data/cli.py`, `__main__.py` | Tạo | CLI `python -m app.eval.pose_data` (§2.12) |
| `datasets/public/manifest.json` | Tạo | Nội dung đúng như §2.7 |
| `shared/eval-contracts/landmark-sequence.v1.example.json` | Tạo | Một ví dụ C4 hợp lệ: squat 3 khung, `source: "ec3d_synth"` |
| `shared/eval-contracts/replay-predictions.v1.example.json` | Tạo | Một ví dụ C5 hợp lệ: squat 2 rep, `engine: "ts"` |
| `ai-services/tests/pose_eval_fixtures.py` | Tạo | Fixture tổng hợp dùng chung: dict giả kết quả `loadmat`, COCO mini, archive giả, ảnh giả |
| `ai-services/tests/test_pose_eval_data_*.py` | Tạo | Test `PEDA-01`..`PEDA-13` |
| `ai-services/requirements-ml.txt` | Sửa | Thêm đúng một dòng `scipy==1.13.1` (đọc `.mat`) cạnh nhóm thư viện model |
| `ai-services/mypy.ini` | Sửa | Thêm mục `[mypy-scipy.*]` với `ignore_missing_imports = True`, cùng kiểu các mục đã có |
| `ai-services/README.md` | Sửa | Thêm mục "Dữ liệu đánh giá công khai": biến `AI_EVAL_PUBLIC_DATA_DIR`, bố cục thư mục, các lệnh CLI |

### 2.2. Lỗi (`errors.py`)

- `EvalContractError(ValueError)`: dữ liệu sai contract. Có thuộc tính `path: str` chỉ vị trí lỗi (vd `joints[3][2]`,
  `frames[4].t_ms`), message tiếng Việt nêu `path`. Cùng tinh thần `PoseRulesError` của `app/video_worker/rules_schema.py`.
- `EvalConfigError(ValueError)`: cấu hình sai (thiếu thư mục dữ liệu, thư mục nằm trong repo, dataset id lạ).
- `EvalDependencyError(RuntimeError)`: thiếu thư viện tuỳ chọn; message nhắc cài `requirements-ml.txt`.
- `ArchiveSecurityError(ValueError)`: archive có phần tử nguy hiểm (§2.8).
- Mọi validator bỏ qua key lạ (tương thích về sau), chỉ báo lỗi key thiếu hoặc sai giá trị.

### 2.3. C1: bộ khớp chuẩn SW12 (`joints.py`)

```python
SW12 = ("left_shoulder", "right_shoulder", "left_elbow", "right_elbow", "left_wrist", "right_wrist",
        "left_hip", "right_hip", "left_knee", "right_knee", "left_ankle", "right_ankle")
FLIP_PAIRS = ((0, 1), (2, 3), (4, 5), (6, 7), (8, 9), (10, 11))
COCO17_IDX = (5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16)        # khớp geometry.COCO_KEYPOINT_INDEX
BLAZEPOSE33_IDX = (11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28)  # khớp frontend landmarks.ts LANDMARK_INDEX
PENN13_IDX = (2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11)            # Penn: đảo trái/phải so với tài liệu (§6 ý 2)
LAYOUTS = {"coco17": COCO17_IDX, "blazepose33": BLAZEPOSE33_IDX, "penn13": PENN13_IDX}
```

- `COCO17_IDX` PHẢI bằng giá trị đọc từ `app/video_worker/geometry.py:COCO_KEYPOINT_INDEX` theo thứ tự SW12 (test so khớp).
- `to_sw12(points: np.ndarray, layout: str) -> np.ndarray`: nhận `(K, C)` hoặc `(T, K, C)`, trả `(12, C)` hoặc `(T, 12, C)`.
  `layout` lạ → `EvalConfigError`; số điểm `K` không khớp layout (17, 33, 13) → `EvalContractError`.
- `sw12_to_coco17(sw12: np.ndarray) -> np.ndarray`: `(12, C)` → `(17, C)`, 5 hàng mặt (0–4) bằng 0, để truyền thẳng vào
  `geometry.measure_joint`, `measure_segment_tilt`, `measure_x_alignment`.
- `sw12_to_blazepose33(sw12: np.ndarray, width: int, height: int) -> np.ndarray`: `(12, 3)` pixel `[x, y, score]` →
  `(33, 4)` `[x / width, y / height, 0.0, score]`, các hàng không thuộc SW12 bằng 0.
- `flip_lr(sw12: np.ndarray) -> np.ndarray`: đổi chỗ từng cặp trong `FLIP_PAIRS` (lật trái/phải cả khung), nhận `(12, C)` hoặc
  `(T, 12, C)`, trả mảng mới. Module sau dùng hàm này để đánh giá "chịu lật" (§6 ý 2).

### 2.4. C2: bản ghi GT `sw-gt/v1` (`records.py`)

Một dòng JSONL mỗi người trong một khung. File: `<data_dir>/gt/<dataset>/<split>.jsonl`. Toạ độ là pixel của ảnh gốc.

| Field | Kiểu / quy tắc |
|---|---|
| `schema` | đúng `"sw-gt/v1"` |
| `dataset` | `"penn_action"` \| `"coco_val2017"` |
| `sample_id` | str không rỗng, duy nhất: Penn `penn:<video_id>:<frame_idx 6 chữ số>`, COCO `coco:<image_id>:<annotation_id>` |
| `video_id` | str \| null. COCO là `null` (khi đó đơn vị bootstrap ở module sau là ảnh) |
| `frame_idx` | int ≥ 0 \| null (Penn: chỉ số khung bắt đầu từ 0) |
| `t_ms` | int ≥ 0 \| null. Penn: `round_half_up(frame_idx * 1000 / PENN_ASSUMED_FPS)` với `PENN_ASSUMED_FPS = 30` |
| `image_path` | str, đường dẫn **tương đối** với thư mục dữ liệu, dùng `/` |
| `width`, `height` | int > 0 |
| `joints` | đúng 12 phần tử theo thứ tự SW12, mỗi phần tử `[x, y, v]`: `x`, `y` số hữu hạn; `v ∈ {0, 1, 2}` (0 không có nhãn, 1 có nhãn nhưng bị che, 2 thấy rõ); `v = 0` thì `x = y = 0` |
| `bbox_xyxy` | `[x1, y1, x2, y2]` với `x2 > x1`, `y2 > y1` \| null |
| `action` | str (nhãn gốc của bộ dữ liệu; COCO là `"coco_person"`) |
| `exercise_slug` | str \| null (slug trong `shared/constants/pose-rules.json`) |
| `view` | `"side"` \| `"front"` \| `"back"` \| `"other"` \| null |
| `split` | `"train"` \| `"val"` \| `"test"` |
| `subject_id` | str \| null |

- `GtRecord` là dataclass `frozen`. `parse_gt_record(obj: object) -> GtRecord` kiểm mọi quy tắc trên, ném `EvalContractError`
  đúng `path`. `GtRecord.to_json_dict()` trả dict theo đúng thứ tự field ở bảng.
- `write_jsonl(path, records)` ghi UTF-8, mỗi dòng một JSON (`ensure_ascii=False`, `separators=(",", ":")`, khoá theo thứ tự
  bảng), tạo thư mục cha nếu thiếu. `read_jsonl(path, parse)` đọc từng dòng, bỏ dòng trống, dòng lỗi ném `EvalContractError`
  có `path` dạng `line <n>: <path bên trong>`.

### 2.5. Adapter Penn Action (`penn.py`)

- `load_penn_mat(path: Path) -> dict[str, Any]`: import `scipy.io` bên trong hàm, gọi `loadmat(path, squeeze_me=True)`, trả
  dict chỉ gồm các khoá §6 ý 1 (bỏ khoá `__header__`… của MATLAB). Không có scipy → `EvalDependencyError`.
- `penn_to_records(video_id: str, mat: Mapping[str, Any], image_size: tuple[int, int] | None = None) -> list[GtRecord]`: một bản
  ghi mỗi khung `t` trong `range(nframes)`. `image_size = (width, height)` đọc từ ảnh khung đầu; có thì dùng làm `width`, `height`,
  không có thì lấy từ `dimensions` (§6 ý 1):
  - `joints`: 12 khớp lấy theo `PENN13_IDX` từ `x[t]`, `y[t]`, `visibility[t]`, bỏ `head`;
  - `v`: `visibility = 1` → 2; `visibility = 0` nhưng toạ độ nằm trong ảnh (`0 < x < width` và `0 < y < height`) → 1;
    còn lại → 0 kèm `x = y = 0`;
  - `bbox_xyxy`: từ `bbox[t]` theo §6 ý 1. Dòng bbox hỏng (NaN, toàn 0, hoặc không có `x2 > x1`, `y2 > y1`) hoặc **không có** (mảng
    `bbox` ít dòng hơn `nframes`, thiếu ở cuối) thì dựng từ
    các khớp có `v > 0`, nới mỗi phía 10% chiều tương ứng và kẹp trong ảnh; không có khớp nào → `null`;
  - `image_path`: `extracted/penn_action/Penn_Action/frames/<video_id>/<t + 1 dạng 6 chữ số>.jpg`;
  - `split`, `view`, `exercise_slug`, `width`, `height` theo §6 ý 1; `subject_id = null`.
- Hằng (tên action đúng như trong file `.mat`, **khác** danh sách trên trang chủ, §6 ý 1): `PENN_ASSUMED_FPS = 30`;
  `FITNESS_ACTIONS = ("squat", "pushup", "pullup", "bench_press", "clean_and_jerk", "jumping_jacks", "situp")`;
  `PENN_ACTION_TO_SLUG = {"squat": "barbell-back-squat", "pushup": "push-up", "pullup": "pull-up",
  "bench_press": "barbell-bench-press"}` (action khác → `null`);
  `PENN_VIEW_MAP = {"left": "side", "right": "side", "front": "front", "back": "back"}` (giá trị lạ → `"other"`).
- Action hay view lạ không ném lỗi.

### 2.6. Adapter COCO val2017 (`coco.py`)

`coco_to_records(annotations: Mapping[str, Any]) -> list[GtRecord]` nhận nội dung `person_keypoints_val2017.json`:
- chỉ lấy annotation `category_id == 1`, `iscrowd == 0`;
- `bbox` `[x, y, w, h]` → `[x, y, x + w, y + h]`; chỉ giữ người có `w * h >= 96 * 96` **và** ít nhất 8/12 khớp SW12 có `v > 0`;
- `joints` lấy từ `keypoints` (17 × 3) theo `COCO17_IDX`, `v` giữ nguyên (0/1/2), `v = 0` thì `x = y = 0`;
- `width`, `height` lấy từ `images[]` theo `image_id`; `image_path = extracted/coco_val2017/val2017/<file_name>`;
- `sample_id = coco:<image_id>:<id>`, `video_id`, `frame_idx`, `t_ms`, `view`, `exercise_slug`, `subject_id` là `null`;
  `action = "coco_person"`; `split = "val"`.

### 2.7. Registry (`registry.py`) và `datasets/public/manifest.json`

- `load_manifest(path: Path = MANIFEST_PATH) -> dict[str, DatasetEntry]` (`MANIFEST_PATH` = `<repo>/datasets/public/manifest.json`).
  Kiểm mỗi dataset có `id`, `title`, `homepage`, `license`, `citation`, `access` (`direct` \| `form` \| `drive`), `accessed`
  (ngày ISO `YYYY-MM-DD`) và `files[]` với `{name, url | null, sha256 | null, bytes | null}`; `sha256` nếu có là 64 ký tự hex thường.
- `sha256_file(path: Path) -> str`: đọc theo khối 1 MiB, trả hex thường.
- `verify_dataset(entry, raw_dir: Path) -> list[FileStatus]`, mỗi file một trạng thái: `ok` (khớp), `mismatch`, `missing`
  (không có file), `unknown` (manifest chưa có `sha256`; vẫn tính và trả mã băm thực tế để người dán vào manifest).
- Nội dung `datasets/public/manifest.json` (agent ghi đúng nguyên văn, chỉ được đổi khoảng trắng):

```json
{
  "version": 1,
  "datasets": [
    {
      "id": "penn_action",
      "title": "Penn Action Dataset",
      "homepage": "http://dreamdragon.github.io/PennAction/",
      "license": "Chỉ dùng cho nghiên cứu; trích dẫn Zhang, Zhu, Derpanis, ICCV 2013. Không phân phối lại dữ liệu.",
      "citation": "W. Zhang, M. Zhu, K. G. Derpanis. From Actemes to Action: A Strongly-supervised Representation for Detailed Action Understanding. ICCV 2013.",
      "access": "direct",
      "accessed": "2026-12-11",
      "files": [
        {"name": "Penn_Action.tar.gz", "url": "https://www.cis.upenn.edu/~kostas/Penn_Action.tar.gz", "sha256": "e3e41bd99deb7b3beb9785f78b209de272bb0fa60ff4432ffa88118907a797de", "bytes": 3235203923}
      ]
    },
    {
      "id": "coco_val2017",
      "title": "COCO 2017 validation (person keypoints)",
      "homepage": "https://cocodataset.org/#download",
      "license": "Annotation: CC BY 4.0. Ảnh: theo điều khoản Flickr của từng ảnh.",
      "citation": "T.-Y. Lin et al. Microsoft COCO: Common Objects in Context. ECCV 2014.",
      "access": "direct",
      "accessed": "2026-12-11",
      "files": [
        {"name": "val2017.zip", "url": "http://images.cocodataset.org/zips/val2017.zip", "sha256": "4f7e2ccb2866ec5041993c9cf2a952bbed69647b115d0f74da7ce8f4bef82f05", "bytes": 815585330},
        {"name": "annotations_trainval2017.zip", "url": "http://images.cocodataset.org/annotations/annotations_trainval2017.zip", "sha256": "113a836d90195ee1f884e704da6304dfaaecff1f023f49b6ca93c4aaae470268", "bytes": 252907541}
      ]
    },
    {
      "id": "ec3d",
      "title": "EC3D: Exercise Correction in 3D",
      "homepage": "https://github.com/Jacoo-Zhao/3D-Pose-Based-Feedback-For-Physical-Exercises",
      "license": "Dữ liệu công bố kèm bài báo ACCV 2022; dùng cho nghiên cứu, trích dẫn bài báo.",
      "citation": "Z. Zhao, S. Kiciroglu, H. Vinzant, Y. Cheng, I. Katircioglu, M. Salzmann, P. Fua. 3D Pose Based Feedback for Physical Exercises. ACCV 2022.",
      "access": "direct",
      "accessed": "2026-12-11",
      "files": [
        {"name": "data_3D.pickle", "url": "https://raw.githubusercontent.com/Jacoo-Zhao/3D-Pose-Based-Feedback-For-Physical-Exercises/master/data/EC3D/data_3D.pickle", "sha256": "a05c8b4f55f2f43637d2d6cbf40722807ea780f47e84090470bd100c927ebbdf", "bytes": 21448352}
      ]
    },
    {
      "id": "repcount_a",
      "title": "RepCount-A (TransRAC)",
      "homepage": "https://svip-lab.github.io/dataset/RepCount_dataset.html",
      "license": "Dùng cho nghiên cứu học thuật theo điều khoản của nhóm tác giả.",
      "citation": "H. Hu, S. Dong, Y. Zhao, D. Lian, Z. Li, S. Gao. TransRAC: Encoding Multi-scale Temporal Correlation with Transformers for Repetitive Action Counting. CVPR 2022.",
      "access": "drive",
      "accessed": "2026-12-11",
      "files": []
    }
  ]
}
```

### 2.8. Giải nén an toàn (`archive.py`)

`safe_extract(archive: Path, dest: Path) -> list[Path]` hỗ trợ `.tar.gz`, `.tgz`, `.tar`, `.zip`:
- kiểm **mọi** phần tử trước khi ghi bất kỳ file nào. Ném `ArchiveSecurityError` nếu có phần tử dùng đường dẫn tuyệt đối,
  chứa `..`, hoặc là symlink, hardlink, thiết bị, FIFO;
- `dest` phải chưa tồn tại hoặc rỗng, nếu không → `EvalConfigError`;
- trả danh sách file đã ghi; đuôi file khác → `EvalConfigError`.

### 2.9. Thư mục dữ liệu (`paths.py`)

- `resolve_data_dir(cli_value: str | None) -> Path`: lấy `cli_value`, không có thì lấy biến môi trường `AI_EVAL_PUBLIC_DATA_DIR`,
  không có nữa → `EvalConfigError` nêu tên biến. Đường dẫn được `resolve()`; phải là thư mục đã tồn tại và **không** nằm trong
  repo (`REPO_ROOT = Path(__file__).resolve().parents[4]`), nếu không → `EvalConfigError`. Biến này khác `AI_EVAL_DATASETS_DIR`
  của `tests/test_real_ml.py` (dữ liệu mẫu nhỏ trong repo).
- Bố cục bên trong: `raw/<dataset>/` (file tải về), `extracted/<dataset>/`, `gt/<dataset>/<split>.jsonl`, `sequences/`, `runs/`.
  Hàm `dataset_dirs(data_dir, dataset) -> DatasetDirs` trả đủ các đường dẫn này.

### 2.10. Lấy mẫu (`sampling.py`)

- `sample_frames(records, stride: int, max_per_video: int | None) -> list[GtRecord]`: giữ bản ghi có `frame_idx % stride == 0`
  (bản ghi `frame_idx` null luôn giữ), rồi cắt tối đa `max_per_video` bản ghi đầu mỗi `video_id`; `stride < 1` → `EvalConfigError`.
- `split_videos(video_ids: Iterable[str], val_frac: float, seed: int) -> tuple[frozenset[str], frozenset[str]]`: sắp id,
  xáo bằng `random.Random(seed)`, lấy `round_half_up(n * val_frac)` id đầu làm val; cùng seed → cùng kết quả; hai tập rời nhau.

### 2.11. C4 chuỗi landmark và C5 kết quả replay (`sequences.py`)

`parse_landmark_sequence(obj) -> LandmarkSequence`, `parse_replay_prediction(obj) -> ReplayPrediction`,
`write_sequence(path, seq)`. Cả hai ném `EvalContractError` đúng `path`, bỏ qua key lạ.

**C4 `sw-landmarks/v1`** (đầu vào replay của app ở M5 và của worker ở M6):

| Field | Quy tắc |
|---|---|
| `schema` | đúng `"sw-landmarks/v1"` |
| `sequence_id`, `exercise_slug` | str không rỗng |
| `source` | `"repcount_a"` \| `"ec3d_synth"` \| `"penn_action"` |
| `fps` | số > 0 |
| `width`, `height` | int > 0 (pixel của khung gốc) |
| `layout` | đúng `"blazepose33"` |
| `model_id` | str \| null (null khi tổng hợp từ GT) |
| `frames` | ≥ 1 phần tử `{t_ms, landmarks}`; `t_ms` int ≥ 0 **tăng nghiêm ngặt**; `landmarks` là null (không thấy người) hoặc đúng 33 phần tử `[x, y, z, visibility]` số hữu hạn, `x`, `y` chuẩn hoá theo khung như MediaPipe, `visibility ∈ [0, 1]` |
| `labels` | `{rep_count: int ≥ 0 \| null, rep_bounds_ms: [[start, end]] \| null với start < end, dataset_mistakes: [str], expected_codes: [str]}` |
| `origin` | `{dataset_sample_id: str, yaw_deg: số \| null, pitch_deg: số \| null, noise_seed: int \| null}` |

**C5 `sw-replay/v1`** (M5 ghi bằng engine TypeScript của app, M6 ghi bằng engine Python của worker, M6 chấm). Đúng 13 key:

| Field | Quy tắc |
|---|---|
| `schema` | đúng `"sw-replay/v1"` |
| `sequence_id`, `exercise_slug` | str không rỗng, chép từ C4 |
| `engine` | `"ts"` \| `"py"` |
| `engine_version` | str không rỗng (vd `0.3.0+v3`) |
| `rules_sha256` | 64 ký tự hex thường: SHA-256 của **bytes thô** file luật đã dùng |
| `rep_count` | int ≥ 0 |
| `rep_events` | danh sách, mỗi phần tử đủ 9 field của `RepEventInput` (`backend/app/schemas/workout.py`): `rep_no` > 0, `start_offset_ms`, `eccentric_ms`, `pause_bottom_ms`, `concentric_ms`, `pause_top_ms` là int ≥ 0, `min_joint_angle_deg`, `max_joint_angle_deg` là số trong [0, 180] hoặc null (max ≥ min khi cả hai có), `is_full_rom` bool |
| `evaluated_frames` | int ≥ 0 |
| `mistake_counts` | dict mã lỗi → int ≥ 1 |
| `count_unit` | `"issues"` (mỗi cặp mã–rep tính một lần) \| `"frames"` |
| `partial_reps` | int ≥ 0 |
| `hold_ms` | int ≥ 0 \| null (bài đếm rep là null) |

### 2.12. CLI (`python -m app.eval.pose_data`)

Chạy từ thư mục `ai-services/`. Mọi lệnh nhận `--data-dir` (mặc định theo §2.9). In bằng `sys.stdout.write`.
Mã thoát: `0` thành công; `1` kiểm tra thất bại (`verify` có `mismatch`/`missing`); `2` lỗi cấu hình hoặc thiếu thư viện.

| Lệnh | Việc |
|---|---|
| `verify [--dataset <id>]` | In bảng trạng thái từng file theo §2.7 |
| `extract --dataset <id>` | `safe_extract` mọi archive trong `raw/<id>/` vào `extracted/<id>/` |
| `convert-penn [--fitness-only]` | Đọc `extracted/penn_action/Penn_Action/labels/*.mat`, đọc kích thước ảnh khung đầu mỗi video bằng Pillow (chỉ đọc header), ghi `gt/penn_action/train.jsonl` và `test.jsonl`, in số video/bản ghi mỗi split |
| `convert-coco` | Đọc `extracted/coco_val2017/annotations/person_keypoints_val2017.json`, ghi `gt/coco_val2017/val.jsonl` |
| `stats` | Ghi `gt/stats.json`: số bản ghi theo dataset × split × action × view, tỉ lệ khớp `v = 2` theo từng khớp SW12 |

## 3. Ngoài phạm vi

- Không tải dữ liệu, không viết downloader (`fetch_samples._download_first_ok` đọc cả file vào RAM, không hợp file 3 GB):
  người tải tay theo URL trong manifest.
- Không chạy model, không tính chỉ số độ chính xác (module `ai-pose-keypoint-eval`).
- Không viết adapter EC3D (module `ai-pose-standards-v3`) và RepCount-A (module `ai-pose-rep-form-eval`).
- Không sửa `app/video_worker/`, `app/eval/*.py` có sẵn, file core (`app/core/`, `app/main.py`, `app/contracts.py`,
  `tests/conftest.py`), `requirements.txt`, `shared/constants/pose-rules.json`.
- Không commit dữ liệu thật hay file sinh từ dữ liệu thật (JSONL, ảnh).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/guides/coding-standards.md` (toàn bộ), `docs/architecture/06-ai-contracts.md` §1, §4, `ai-services/README.md`.
- `ai-services/app/video_worker/geometry.py` (`COCO_KEYPOINT_INDEX`, `round_half_up`, `measure_joint`),
  `ai-services/app/video_worker/rules_schema.py` (mẫu lỗi có `path`), `ai-services/app/eval/fetch_samples.py`
  (`DEFAULT_DATASETS_DIR`), `ai-services/tests/test_eval_utils.py` (`_top_level_imports`), `ai-services/tests/test_video_worker_rules.py` (`KP`).

## 5. Test cases

Mỗi test gắn `@pytest.mark.tc("<ID>")`. Mọi test chạy không cần scipy thật, không cần mạng, không cần dữ liệu thật.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| PEDA-01 | `joints` | So từng hằng với bảng §2.3; `to_sw12` trên mảng `(17, 3)`, `(33, 4)`, `(13, 3)` và `(T, 17, 3)`; `flip_lr` trên `(12, 3)` và `(T, 12, 3)` | Đúng thứ tự hàng; `COCO17_IDX` bằng giá trị đọc từ `geometry.COCO_KEYPOINT_INDEX`; `to_sw12(…, "penn13")` lấy hàng 2 của Penn làm `left_shoulder`; `flip_lr` đổi đúng 6 cặp và lật hai lần thì về như cũ; layout lạ → `EvalConfigError`; số điểm sai → `EvalContractError` |
| PEDA-02 | `sw12_to_coco17`, `sw12_to_blazepose33` | Hông–gối–cổ chân dựng thành góc gối 90° trong SW12 | `geometry.measure_joint(coco17, ("hip","knee","ankle"), 0.5)` trả góc 90 ± 0.01; 5 hàng mặt bằng 0; bản 33 điểm chia đúng `width`, `height`, hàng ngoài SW12 bằng 0 |
| PEDA-03 | `parse_gt_record`, `read_jsonl`, `write_jsonl` | Ghi rồi đọc 3 bản ghi hợp lệ; rồi lần lượt: 11 khớp, `v = 3`, `x = NaN`, `split = "dev"`, bbox `x2 < x1`, `schema` sai, `v = 0` mà `x ≠ 0` | Đọc lại giống hệt; mỗi lỗi ném `EvalContractError` có `path` đúng chỗ (vd `joints`, `joints[0][2]`, `split`) |
| PEDA-04 | `penn_to_records` | Dict giả kết quả `loadmat` 3 khung theo đúng khoá và kiểu ở §6 ý 1 (`action = "squat"`, `pose = "left"`, `train = -1`, `dimensions = [270, 481, 3]`), có một khớp thấy rõ, một khớp bị che trong ảnh, một khớp ngoài ảnh; gọi lần hai với `image_size = (480, 270)` | 3 bản ghi; `v` lần lượt 2/1/0 đúng quy tắc §2.5; bỏ `head`; khớp lấy theo `PENN13_IDX`; `split = "test"`, `view = "side"`, `exercise_slug = "barbell-back-squat"`; không có `image_size` thì `width = 481`, `height = 270`, có thì `width = 480`; `t_ms` 0/33/67; `image_path` đúng mẫu |
| PEDA-05 | `penn_to_records` | `action` và `pose` lạ; một dòng bbox toàn 0 | Không ném lỗi; `exercise_slug = null`, `view = "other"`; bbox khung đó dựng từ khớp, nới 10%, kẹp trong ảnh |
| PEDA-06 | `load_penn_mat` | `scipy`/`scipy.io` giả đặt vào `sys.modules`; rồi chặn import `scipy` | Bản giả: trả dict không có khoá `__header__`; bị chặn: `EvalDependencyError` nhắc `requirements-ml.txt` |
| PEDA-07 | `coco_to_records` | COCO mini gồm: người crowd, người 0 khớp, người nhỏ (50×50), người lớn chỉ 6/12 khớp, người hợp lệ | Chỉ giữ người hợp lệ; bbox xywh → xyxy; `video_id = null`; `sample_id` đúng mẫu; `width`, `height` lấy từ `images[]` |
| PEDA-08 | `sample_frames`, `split_videos` | 10 video × 9 khung; `stride = 3`, `max_per_video = 2`; tách val 20% với cùng seed hai lần | Đúng khung giữ lại; cùng seed → cùng tập; train ∩ val = ∅, hợp lại đủ 10 video; `stride = 0` → `EvalConfigError` |
| PEDA-09 | `load_manifest`, `sha256_file`, `verify_dataset` | File `datasets/public/manifest.json` thật; thư mục tạm có 1 file khớp, 1 file sai nội dung, 1 file thiếu, 1 dataset chưa có `sha256` | Manifest thật hợp lệ và có đủ 4 dataset; `sha256_file` khớp `hashlib`; trạng thái lần lượt `ok`, `mismatch`, `missing`, `unknown` (kèm mã băm thực tế) |
| PEDA-10 | `safe_extract` | Tar và zip giả có phần tử `../x`, đường dẫn tuyệt đối, symlink; một archive hợp lệ; thư mục đích không rỗng | Ba archive độc → `ArchiveSecurityError`, không file nào được ghi; archive hợp lệ → đúng danh sách file; đích không rỗng → `EvalConfigError` |
| PEDA-11 | `resolve_data_dir` | Không tham số, không biến môi trường; thư mục nằm trong repo; thư mục tạm ngoài repo qua tham số và qua biến môi trường | Hai ca đầu → `EvalConfigError`; hai ca sau trả đúng đường dẫn đã `resolve()` |
| PEDA-12 | `parse_landmark_sequence`, `parse_replay_prediction` | Hai file ví dụ trong `shared/eval-contracts/`; rồi lần lượt: 32 landmark, `t_ms` không tăng, `visibility = 1.2`, `width = 0`, `engine = "js"`, `rules_sha256` 63 ký tự, rep event thiếu `is_full_rom` | Hai ví dụ hợp lệ; mỗi lỗi ném `EvalContractError` đúng `path` |
| PEDA-13 | CLI và lazy import | Chạy `main(["convert-penn", …])`, `main(["convert-coco", …])`, `main(["stats", …])` trên thư mục tạm có fixture (`load_penn_mat` được thay bằng hàm giả); `urllib.request.urlopen` bị patch ném lỗi; quét AST `app/eval/pose_data/*.py` | Exit `0`, ghi đúng JSONL và `stats.json`; không gọi mạng; không file nào import `scipy`, `cv2`, `ultralytics`, `torch`, `mediapipe`, `matplotlib` ở cấp module; `--data-dir` nằm trong repo → exit `2` |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

1. **Định dạng Penn Action** (trinh sát ngày 11/12/2026 trên cả 2.326 file, `scipy.io.loadmat(..., squeeze_me=True)`):
   - Khoá: `action` (str), `pose` (str), `x`, `y` (float64, `(nframes, 13)`), `visibility` (uint8 0/1, `(nframes, 13)`), `train`
     (int), `bbox` (float64, `(nframes, 4)`), `dimensions` (uint16, 3 phần tử), `nframes` (int). Với 1 khung, `squeeze_me` trả mảng 1
     chiều: dùng `np.atleast_2d`.
   - `action` có 15 giá trị, tên **khác** trang chủ: `baseball_pitch`, `baseball_swing`, `bench_press`, `bowl`, `clean_and_jerk`,
     `golf_swing`, `jump_rope`, `jumping_jacks`, `pullup`, `pushup`, `situp`, `squat`, `strum_guitar`, `tennis_forehand`, `tennis_serve`.
   - `pose` có đúng 4 giá trị `front`, `back`, `left`, `right`.
   - `train`: `1` → `"train"` (1.258 video), `-1` → `"test"` (1.068 video). Lớp tập luyện (train/test): squat 114/117, pushup
     104/107, pullup 98/101, bench_press 69/71, clean_and_jerk 43/45, jumping_jacks 56/56, situp 50/50.
   - `nframes` bằng số dòng của `x` và bằng số ảnh trong `frames/<video_id>/` ở cả 2.326 video; ảnh tên `000001.jpg`… (bắt đầu từ 1).
   - `bbox` là `[x1, y1, x2, y2]`: mép phải chỉ cách khớp thấy rõ xa nhất trung vị 8 px. 5 video có vài dòng bbox hỏng, xử lý theo
     §2.5. Chạy thật còn thấy 2 video (1154, 1865) có `bbox` ít hơn `nframes` đúng 1 dòng: dòng thiếu coi như dòng hỏng; mảng
     nhiều dòng hơn `nframes` vẫn là lỗi.
   - `dimensions` là `[height, width, nframes]`. Khoảng 6% video ghi `width` lớn hơn ảnh thật 1 px (481 so với 480), nên ưu tiên
     kích thước ảnh thật.
   - Khớp có `visibility = 0` hầu như vẫn có toạ độ nằm trong ảnh (469.447 điểm, là vị trí người gán ước lượng); chỉ 54 điểm nằm
     ngoài ảnh hoặc ≤ 0.
2. **Ánh xạ khớp Penn và quy ước trái/phải.** Trang chính thức <http://dreamdragon.github.io/PennAction/> ghi thứ tự: 1 head,
   2 left_shoulder, 3 right_shoulder, 4 left_elbow, 5 right_elbow, 6 left_wrist, 7 right_wrist, 8 left_hip, 9 right_hip, 10 left_knee,
   11 right_knee, 12 left_ankle, 13 right_ankle. Nhưng trinh sát cho thấy **nhãn "left" thực tế là bên phải của người**:
   - video nhìn chính diện: khớp ghi `left` nằm bên trái ảnh (tức bên phải của người) ở 398/461 video;
   - video nhìn sau lưng: khớp ghi `left` nằm bên phải ảnh (cũng là bên phải của người) ở 476/566 video;
   - đã vẽ khung xương lên ảnh để kiểm bằng mắt.
   Vì vậy `PENN13_IDX` đảo từng cặp (SW12 `left_shoulder` ← chỉ số 2 của Penn, đếm từ 0). Khoảng 15% video còn lại không theo quy ước
   này, có cả video tự mâu thuẫn giữa các khung. Đây là nhiễu nhãn, adapter **không** tự sửa; module sau đánh giá thêm kiểu "chịu lật"
   bằng `flip_lr`.
3. `PENN_ASSUMED_FPS = 30`: file `.mat` không ghi fps; số này là giả định, module sau ghi nó vào `run-manifest.json`.
4. Chỉ `requirements-ml.txt` có scipy. CI cài `requirements.txt`, nên test giả scipy qua `monkeypatch.setitem(sys.modules, …)`
   như mẫu AVW-17 và không bao giờ import scipy thật.
5. COCO val2017 dùng làm mốc so sánh chung; `split = "val"` giữ đúng tên gốc, module sau không lọc COCO theo split.
6. Chạy trên dữ liệu thật là việc của người (không phải agent): đặt `AI_EVAL_PUBLIC_DATA_DIR` ra ngoài repo, tải file vào
   `raw/<dataset>/` theo URL trong manifest, rồi từ `ai-services/` chạy `python -m app.eval.pose_data verify`, `extract`,
   `convert-penn`, `convert-coco`, `stats`. Truyền đường dẫn dữ liệu bằng tham số, không `cd` vào thư mục dữ liệu.
7. Mọi hàm theo `coding-standards.md` §1 (≤ 40 dòng, file ≤ 300 dòng, ≤ 4 tham số, lồng ≤ 3, complexity ≤ 10). Không làm gãy test
   có sẵn (`test_eval_utils.py`, `test_video_worker_*.py`, `test_eval_calibrate.py`).
