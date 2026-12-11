---
module: ai-pose-rep-form-eval
branch: feat/add-rep-form-eval
commit_scope: ai-pose-rep-form-eval
owner: member3
target: ai-services
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy, standards
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: Đánh giá đếm rep và bắt lỗi form (E7, E8, độ khớp app–worker, tốc độ worker)

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Trả lời bằng số liệu câu hỏi "luật đếm rep và bắt lỗi đúng đến đâu", chạy trên **đúng** code đang chạy:
- engine TypeScript của app (qua kết quả replay C5 do module `fe-pose-engine-v3` ghi);
- engine Python của worker video (module này chạy).

Phạm vi:
- **E7** đếm rep;
- **E8** bắt lỗi form trên tập test của EC3D (người tập thứ tư), kèm số lần báo nhầm mỗi phút trên các chuỗi làm đúng (chỉ số UX E11);
- **độ khớp** giữa engine app và engine worker trên cùng chuỗi landmark;
- **tốc độ xử lý** của worker (một phần E10).

Thuộc chức năng 5 và 6. Không thêm route API.

## 2. Phạm vi

Package mới `ai-services/app/eval/rep_form/`, cộng một hàm đọc-chỉ trong `app/video_worker/analyzer.py`. Dùng lại `app/eval/pose_data/`
(C1, C4, C5, `sequences`), `app/eval/pose_accuracy/` (`runners`, `stats`, C7), `app/eval/standards/` (`projection`, `ec3d`).
Không import thư viện nặng ở cấp module. Bộ phân loại học máy (so luật với logistic regression) **đã bị cắt** khỏi đợt này.

### 2.1. File thêm / sửa

| File | Hành động | Mô tả |
|---|---|---|
| `ai-services/app/eval/rep_form/__init__.py`, `__main__.py`, `cli.py` | Tạo | Package và CLI (§2.7) |
| `ai-services/app/eval/rep_form/repcount.py`, `rep_metrics.py` | Tạo | Đọc nhãn RepCount-A, chỉ số đếm rep (§2.2) |
| `ai-services/app/eval/rep_form/engine_py.py` | Tạo | Chạy engine Python của worker trên video hoặc C4, ghi C5 (§2.3) |
| `ai-services/app/eval/rep_form/parity.py` | Tạo | So khớp kết quả app (`ts`) với worker (`py`) (§2.4) |
| `ai-services/app/eval/rep_form/export.py` | Tạo | Video → C4 bằng BlazePose (§2.5) |
| `ai-services/app/eval/rep_form/ec3d_synth.py` | Tạo | EC3D 3D → C4 2D có nhiễu như model thật (§2.5) |
| `ai-services/app/eval/rep_form/form_metrics.py`, `maps/ec3d_mistakes.json` | Tạo | P/R/F1 theo mã lỗi, ma trận nhầm lẫn, báo nhầm mỗi phút (§2.6) |
| `ai-services/app/eval/rep_form/report.py` | Tạo | Báo cáo Markdown/CSV/JSON tất định |
| `ai-services/app/video_worker/analyzer.py` | Sửa | Thêm hàm đọc-chỉ `PoseAnalyzer.mistake_frame_counts()` (trả bản sao), không đổi hành vi |
| `ai-services/tests/test_rep_form_*.py` | Tạo | Test `PRFE-01`..`PRFE-11` |
| `ai-services/README.md` | Sửa | Mục "Đánh giá đếm rep và bắt lỗi": lệnh §2.7 |

### 2.2. Đếm rep (`repcount.py`, `rep_metrics.py`)

- `load_repcount_csv(path) -> list[RepCountRecord]`: đọc CSV nhãn của RepCount-A gồm các cột `name`, `type`, `count`, `L1`…`Ln` (biên các
  chu kỳ theo chỉ số khung). Mỗi bản ghi là `{video_id, video_path, action_type, exercise_slug | null, count, cycles: [(start, end)],
  split, count_mismatch}`, trong đó `count_mismatch = (count != số chu kỳ)`. Ánh xạ `type` → slug chỉ cho `squat`, `push_up`,
  `pull_up`, `bench_pressing`; loại khác là `null`.
- `rep_count_metrics(pred, gt) -> dict`:
  - `mae`;
  - `nmae` (kiểu TransRAC: trung bình `|pred − gt| / gt`, bỏ mẫu `gt = 0`);
  - `obo` (tỉ lệ `|pred − gt| ≤ 1`);
  - `exact` (tỉ lệ đúng tuyệt đối);
  - theo từng lớp;
  - CI 95% bootstrap theo video (`pose_accuracy.stats.bootstrap_ci`).

### 2.3. Engine Python của worker (`engine_py.py`)

- (a) **Từ video:** `app/video_worker/video_io.py:OpenCvCodec` + `pose_model.load_yolo_pose` + `PoseAnalyzer` (có hoặc không
  `PoseStabilizer`), không render. Đo **giây xử lý trên mỗi phút video**, bỏ 10 khung đầu (khởi động).
- (b) **Từ C4:** đổi landmark BlazePose-33 chuẩn hoá thành mảng COCO17 pixel (nhân `width`/`height`, `visibility` thành `conf`, chỉ số 33 → 17
  theo `pose_data.joints`), rồi cho qua đúng `PoseAnalyzer`.
- Cả hai ghi C5 `sw-replay/v1` với `engine: "py"` (spec `ai-pose-eval-data` §2.11):
  - `rep_events` đủ 9 field;
  - `mistake_counts` lấy từ `PoseAnalyzer.mistake_frame_counts()` với `count_unit: "frames"`;
  - `partial_reps` đếm số rep có `is_full_rom = false`;
  - `hold_ms` cho bài isometric theo công thức của C5.

### 2.4. Độ khớp app–worker (`parity.py`)

`compare_engines(ts_dir, py_dir) -> ParityReport`: ghép file C5 theo `sequence_id`. Với mỗi chuỗi:
- `rep_count` có khớp không;
- chênh lệch `start_offset_ms` của các rep cùng thứ tự;
- chỉ số Jaccard giữa tập mã lỗi hai bên.
Thiếu một phía thì chuỗi đó được ghi `missing`.

Báo cáo nêu rõ các khác biệt **đã biết** của worker so với app: debounce theo số khung thay vì thời gian, reset bộ lọc theo `>` thay vì
`>=`, và mã partial không được ghi vào số đếm lỗi. Module `ai-video-worker-v3` (sửa các khác biệt này) đã bị cắt khỏi đợt này, nên
chênh lệch được báo như một hạn chế.

### 2.5. Sinh chuỗi landmark (`export.py`, `ec3d_synth.py`)

- `export.py`: video → C4 bằng `pose_accuracy.runners.BlazePoseRunner` ở chế độ VIDEO; `t_ms` = `analyzer.frame_time_ms(i, fps)`.
- `ec3d_synth.py`: mỗi chuỗi EC3D (đọc bằng `standards.ec3d`) → C4:
  - chiếu 2D bằng `standards.projection`, với yaw ~ U(−15°, 15°) và pitch ~ U(0°, 15°);
  - thêm nhiễu Gauss cho từng khớp, độ lệch chuẩn σ_j = NME_j × chiều dài thân / √(π/2), NME_j lấy từ C7 của BlazePose Full;
  - bỏ khung theo xác suất (1 − tỉ lệ phát hiện);
  - seed cố định, nên cùng seed cho cùng kết quả;
  - `labels.dataset_mistakes` là tên nhãn EC3D, `labels.expected_codes` theo bản đồ §2.6, `labels.rep_count = 1` (mỗi chuỗi EC3D là
    một rep).

### 2.6. Chấm bắt lỗi (`form_metrics.py`, `maps/ec3d_mistakes.json`)

- **Bản đồ nhãn EC3D → kết quả mong đợi.** Agent ghi `maps/ec3d_mistakes.json` nguyên văn:

```json
{
  "SQUAT": {"correct": "none", "not_low_enough": "SQUAT_SHALLOW_DEPTH", "front_bent": "SQUAT_BACK_ROUNDING",
            "feet_too_wide": "uncovered", "knees_inward": "uncovered"},
  "Lunges": {"correct": "none", "not_low_enough": "partial_rom", "knee_passes_toe": "uncovered"},
  "Plank": {"correct": "none", "arched_back": "PLANK_HIP_SAG", "hunch_back": "PLANK_HIP_PIKE"}
}
```

- **Chỉ số theo từng mã lỗi:** precision, recall, F1; macro-F1; ma trận nhầm lẫn.
- **Ca đặc biệt:**
  - `partial_rom` lấy từ `rep_events[].is_full_rom = false`;
  - nhãn `uncovered` được đếm riêng ("chưa bao phủ"), không tính vào điểm.
- **Báo nhầm mỗi phút:** trên các chuỗi `correct`, số lần có mã lỗi bất kỳ chia tổng thời lượng (phút). Đây là chỉ số UX của E11.
- Chỉ chạy trên tập **test** của EC3D (người `Vidit`); tập train đã dùng để hiệu chỉnh ngưỡng ở module `ai-pose-standards-v3`.

### 2.7. CLI (`python -m app.eval.rep_form`)

Chạy từ `ai-services/`, in bằng `sys.stdout.write`. Mã thoát `0` thành công, `2` lỗi cấu hình.

| Lệnh | Việc |
|---|---|
| `convert-repcount --raw <thư mục> --split test --classes squat,push_up,pull_up,bench_pressing` | Ghi danh sách bản ghi RepCount-A |
| `export-landmarks --task <file .task> --videos <thư mục> --out <thư mục C4>` | §2.5 |
| `synth-ec3d --ec3d <jsonl> --metrics <C7> --seed 0 --split test --out <thư mục C4>` | §2.5 |
| `run-py (--videos <thư mục> --weights <file .pt> \| --sequences <thư mục C4>) --out <thư mục C5>` | §2.3 |
| `score-reps --pred <thư mục C5> [--pred …] --gt <nhãn> --out <thư mục>` | §2.2 |
| `parity --a <thư mục C5 ts> --b <thư mục C5 py> --out <thư mục>` | §2.4 |
| `score-form --pred <thư mục C5> --sequences <thư mục C4> --out <thư mục>` | §2.6 |

## 3. Ngoài phạm vi

- Không sửa logic worker (debounce, reset, mã partial: module `ai-video-worker-v3` đã cắt); không đổi luật hay ngưỡng.
- Không viết bộ phân loại học máy; không tải dữ liệu; không chạy model thật trong test.
- Không sửa file core, `requirements*.txt`, `shared/`, engine TypeScript.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/features/ai-pose-eval-data.md` §2.11 (C4, C5); `docs/features/ai-pose-keypoint-eval.md` §2.4, §2.7, §2.9;
  `docs/features/ai-pose-standards-v3.md` §2.2, §2.5; `docs/features/fe-pose-engine-v3.md` §2.3.
- `docs/guides/coding-standards.md` (toàn bộ), `docs/architecture/06-ai-contracts.md` §3.3, `ai-services/README.md`.
- `ai-services/app/video_worker/analyzer.py`, `stabilizer.py`, `video_io.py`, `pose_model.py`; `ai-services/app/eval/report.py`
  (`compute_rep_accuracy`); `ai-services/tests/test_video_worker_robustness.py` (`_squat_wave`),
  `ai-services/tests/test_video_worker_analyzer.py` (`SQ_RULE`).

## 5. Test cases

Mỗi test gắn `@pytest.mark.tc("<ID>")`. Không mạng, không dữ liệu thật, không model thật.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| PRFE-01 | `load_repcount_csv` | CSV mẫu có 3 video, một video có số đếm lệch số chu kỳ, một lớp không có luật | `count`, cặp chu kỳ, slug đúng; video lệch có `count_mismatch = true`; lớp không có luật có slug `null` |
| PRFE-02 | `rep_count_metrics` | pred [5, 4, 7, 0], gt [5, 5, 5, 2] | MAE 1.25, nMAE 0.4, OBO 0.5, exact 0.25 |
| PRFE-03 | `engine_py` (video) | Codec và estimator giả phát chuỗi `_squat_wave(5)` | C5 hợp lệ với `engine: "py"`, `rep_count = 5`, rep event đủ 9 field |
| PRFE-04 | `engine_py` (C4) | C4 tổng hợp; mảng COCO17 tương đương chạy trực tiếp | Đổi toạ độ đúng (nhân `width`/`height`, visibility thành conf, chỉ số 33 → 17); kết quả bằng kết quả chạy trực tiếp |
| PRFE-05 | `PoseAnalyzer.mistake_frame_counts` | Chuỗi có vi phạm | Trả bản sao khớp mã lỗi trong feedback; sửa bản trả về không ảnh hưởng analyzer; AVW-08 không đổi |
| PRFE-06 | `compare_engines` | Cặp C5 khớp; cặp lệch số rep; chuỗi chỉ có phía `py` | Bảng khớp và Jaccard đúng; chuỗi thiếu phía `ts` ghi `missing` |
| PRFE-07 | `export` | Runner giả, 10 khung | C4 hợp lệ, `t_ms` bằng `frame_time_ms` |
| PRFE-08 | `ec3d_synth` | Cùng seed hai lần; nhiễu 0 và yaw 0 | Giống hệt; nhiễu 0 + yaw 0 cho đúng phép chiếu của `standards.projection` |
| PRFE-09 | `form_metrics` | C5 + C4 tổng hợp có đủ nhãn `correct`, lỗi được bao phủ và `uncovered` | Bản đồ nhãn áp đúng; `uncovered` đếm riêng; P/R/F1, ma trận nhầm lẫn và báo nhầm mỗi phút đúng như tính tay |
| PRFE-10 | Tốc độ worker | Đồng hồ giả được tiêm vào | Giây xử lý mỗi phút video đúng; 10 khung đầu bị bỏ |
| PRFE-11 | Báo cáo, CLI, AST | Chạy hai lần `score-reps`, `parity`, `score-form` trên fixture; quét AST `app/eval/rep_form/*.py`; `urlopen` bị patch ném lỗi | Kết quả giống từng byte; không import `cv2`, `ultralytics`, `torch`, `mediapipe`, `matplotlib`, `scipy` ở cấp module; không gọi mạng |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

1. **Kết quả chính là E8** trên EC3D test (chuỗi sinh từ 3D có nhiễu như model thật, vì EC3D không có video) và **độ khớp app–worker**.
   RepCount-A **chỉ chạy nếu kịp**: code adapter vẫn làm vì rẻ, nhưng tải và chạy là tuỳ chọn.
2. Mỗi chuỗi EC3D là một rep, nên E7 trên EC3D kiểm việc "đếm được đúng 1 rep". Đếm nhiều rep liên tiếp chỉ có số liệu khi chạy RepCount-A.
   Không có RepCount-A thì ghi rõ là hạn chế.
3. **Lệnh thủ công** (Claude chạy, có dữ liệu), sau khi module merge:
   1. `synth-ec3d --metrics <C7 BlazePose Full> --seed 0 --split test`;
   2. replay TypeScript bằng lệnh của module `fe-pose-engine-v3` cho ra thư mục C5 `ts`;
   3. `run-py --sequences` cho ra thư mục C5 `py`;
   4. `score-form` (E8, kèm báo nhầm mỗi phút cho E11), rồi `parity`;
   5. `run-py --videos --weights models/pose/best.pt` để đo tốc độ worker (E10).
   Nếu kịp: `convert-repcount` (tập con squat, push_up, pull_up, bench_pressing) → `export-landmarks` → `score-reps`.
4. Chạy trên cả luật v2 và luật v3 (trước/sau khi áp ngưỡng mới) để có số liệu so sánh; luật v2 lấy bằng `git show`.
5. Mọi hàm theo `coding-standards.md` §1. Không làm gãy test có sẵn.
