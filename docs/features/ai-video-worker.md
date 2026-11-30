---
module: ai-video-worker
branch: feat/add-video-pose-worker
commit_scope: ai-video-worker
owner: member3
target: ai-services
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: AI worker phân tích video (YOLOv8-Pose) trong `ai-services`

> Spec này là **đầu vào duy nhất** của agent flow (`scripts/agent-flow/README.md`).
> Agent không được sửa file này. Muốn đổi phạm vi hay test case thì sửa file rồi chạy lại runner.

## 1. Mục tiêu

Module làm phần **AI Worker (Python)** của luồng video phía server. Luồng này phục vụ **chức năng số 6, Đếm Set/Rep và Đo Tempo** và chức năng 5 Option 1B trong "Mô tả dự án":
- Bước 2: "AI Worker (Python) kéo tác vụ từ Queue về, bắt đầu chạy model nhận diện trên từng khung hình video".
- Bước 3: "tính toán các góc khớp, phát hiện lỗi form, vẽ đè khung xương/nhãn cảnh báo lên video gốc".
- Bước 4: "AI Worker đẩy video kết quả lên Storage, báo Core Backend cập nhật trạng thái thành COMPLETED".
- Công nghệ: "YOLOv8-Pose (Ultralytics)", "OpenCV (Python) dùng để trích xuất frame, vẽ khung xương và render lại file MP4".
- Mục 6: "FSM. Chuyển đổi trạng thái UP -> DOWN -> UP dựa trên sự thay đổi góc của khớp so với ngưỡng"; tempo là "hiệu số thời gian giữa các lần chuyển đổi trạng thái FSM".

Vòng lặp làm đúng `06-ai-contracts.md` §3.3:
1. `claim`;
2. tải video gốc;
3. chạy YOLOv8-Pose trên từng frame, đo góc khớp, cho FSM đếm rep và đo tempo, kiểm luật tư thế, vẽ khung xương, render MP4;
4. gửi `result` (hoặc `failure`);
5. thử lại khi lỗi mạng (backoff 2, 4, 8 giây).

Luật tư thế và FSM đọc **chung** `shared/constants/pose-rules.json` với điện thoại. Hành vi phải trùng đúng bản TypeScript của `fe-pose-logic`.

Hiện trạng code (đã kiểm bằng Glob/Read):
- **Đã có, module `ai-core`:**
  - `app/main.py`, `app/core/config.py` (`SERVICE_ROOT`, `MODELS_DIR`, `BACKEND_URL`, `AI_WORKER_TOKEN`, `AI_WORKER_POLL_SECONDS`, `ENVIRONMENT`, `get_settings()` có `lru_cache`);
  - `app/core/errors.py`, `app/core/models.py`, `app/core/logging.py`, `app/contracts.py` (chỉ có model §2, **không** có model worker);
  - `tests/conftest.py` (`client`, `clean_registry` autouse);
  - `pytest.ini` (marker `tc`);
  - `mypy.ini` (bỏ qua stub `ultralytics.*`, `cv2.*`, `mediapipe.*`).
  - Các module `app/equipment/` và `app/recovery/` đã có, dùng làm mẫu (nạp lười, adapter ultralytics, test bằng module giả).
- **Đã có ở các phụ thuộc:**
  - `be-video-worker-api`: `backend/app/api/v1/endpoints/video_job_worker.py` có đủ 4 route §3.2. `backend/app/schemas/video_job.py` có `ClaimVideoJobRequest`, `ClaimedVideoJobResponse`, `VideoJobWorkerResult`, `VideoJobFailureRequest`, `VideoJobResponse`. `backend/app/schemas/workout.py` có `RepEventInput`. Backend kiểm video kết quả: 1 byte đến 200 MiB, và `data[4:8] == b"ftyp"`.
  - `fe-pose-logic`: `shared/constants/pose-rules.json` (6 slug), `frontend/src/utils/pose/*.ts`, `frontend/__tests__/fe-pose-*.test.ts`. Giá trị mặc định model ở backend: `DEFAULT_MODEL_NAME = "yolov8_pose"`, `DEFAULT_MODEL_VERSION = "8.2.0"` (`video_job_service.py`).
- **Môi trường test:** `ai-services/.venv` có `numpy`, `httpx`. **Không có** `cv2`, `ultralytics`, `torch`, vì chúng nằm ở `requirements-ml.txt`. Vì vậy mọi import thư viện nặng phải nằm trong hàm, và test dùng module giả.
- **Chưa có:** package `app/video_worker/`.

## 2. Phạm vi

Module **không có endpoint HTTP** trong ai-services (`routes: []`). Worker chạy thành tiến trình riêng: `python -m app.video_worker` (cwd = `ai-services/`). Worker là **client** của 4 route backend sau (06 §3.2). Module này không tạo route nào:

| Method | Path (backend) | Worker dùng để |
|---|---|---|
| POST | `/api/v1/ai/video-jobs/claim` | Nhận job; `204` nghĩa là hết job |
| GET | `/api/v1/ai/video-jobs/{job_id}/source-video` | Tải video gốc |
| POST | `/api/v1/ai/video-jobs/{job_id}/result` | `multipart/form-data`: part `video` (MP4) và part `result` (chuỗi JSON `VideoJobWorkerResult`) |
| POST | `/api/v1/ai/video-jobs/{job_id}/failure` | `{"error_message": "…"}` |

Mọi request gửi header `X-Worker-Token: <AI_WORKER_TOKEN>`. URL gốc là `get_settings().BACKEND_URL` (06 §3.1). DB: không dùng; worker không ghi DB (06 §1).

### 2.1. Layout (bắt buộc, vì test dùng các tên này)

Tạo mới trong `ai-services/app/video_worker/`. Mỗi file ≤ 300 dòng; tách file con nếu cần, nhưng tên công khai phải import được từ đúng module ghi dưới đây:

| File | Nội dung công khai |
|---|---|
| `__init__.py` | (trống hoặc docstring) |
| `__main__.py` | `from app.video_worker.cli import main; sys.exit(main())` |
| `rules.py` | `POSE_RULES_PATH = SERVICE_ROOT.parent / "shared" / "constants" / "pose-rules.json"`; dataclass frozen `RepRule`, `FormCheck`, `ExerciseRule`, `PoseRules`; `PoseRulesError(ValueError)` có thuộc tính `path: str`; `validate_pose_rules(raw: object) -> PoseRules`; `load_pose_rules(path: Path = POSE_RULES_PATH) -> PoseRules` |
| `geometry.py` | `round_half_up(value: float, digits: int = 0) -> float`; `angle_deg(a, b, c) -> float \| None`; `COCO_KEYPOINT_INDEX`; `pick_side(pose, joint, min_visibility) -> str \| None`; `measure_joint(pose, joint, min_visibility) -> JointMeasure \| None` (`side`, `angle_deg`) |
| `rep_counter.py` | `RepEvent` (dataclass, có `to_dict()`), `RepUpdate`, `RepCounter(rule: RepRule)` có `update(t_ms, angle_deg) -> RepUpdate`, `reps() -> list[RepEvent]`, `reset()`; `phase_of(state, rule)` |
| `form_check.py` | `PoseViolation` (`mistake_code`, `severity`, `joint`, `side`, `measured_angle_deg`); `check_pose(rule: ExerciseRule, pose, phase, min_visibility) -> list[PoseViolation]` |
| `tempo.py` | `TempoSummary`; `summarize_tempo(reps) -> TempoSummary \| None`; `correct_form_pct(evaluated, violating) -> float \| None` |
| `feedback.py` | `build_feedback(reps: list[RepEvent], violation_frames: dict[str, int]) -> str` |
| `analyzer.py` | `frame_time_ms(index: int, fps: float) -> int`; `FrameMark` (`segments`, `rep_count`); `AnalysisSummary` (`rep_events`, `overall_score`, `correct_form_pct`, `feedback_summary`, `measured_frames`); `PoseAnalyzer(rule: ExerciseRule, min_visibility: float, fps: float)` có `add_frame(pose) -> FrameMark` và `finish() -> AnalysisSummary` |
| `skeleton.py` | `COCO_SKELETON_EDGES`; `Segment` (`start: tuple[int, int]`, `end: tuple[int, int]`, `is_violation: bool`); `skeleton_segments(pose, min_visibility, violations) -> list[Segment]` |
| `video_io.py` | Protocol `VideoSource` (`fps`, `width`, `height`, `frames()`), `VideoSink` (`write(frame)`, `close()`), `VideoCodec` (`open_source(path)`, `open_sink(path, fps, size)`, `draw(frame, segments, rep_count)`); `VideoDecodeError`, `VideoEncodeError`; `OpenCvCodec` (import `cv2` trong hàm) |
| `pose_model.py` | `MODEL_NAME = "yolov8_pose"`, `MODEL_VERSION = "8.2.0"`, `DEFAULT_WEIGHTS = "yolov8n-pose.pt"`; Protocol `PoseEstimator` (`predict(frame) -> np.ndarray \| None`, mảng `(17, 3)` gồm x, y pixel và độ tin cậy); `load_yolo_pose(weights: str) -> PoseEstimator`; `load_pose_estimator() -> PoseEstimator` |
| `schemas.py` | Pydantic `ClaimedJob`, `RepEventInput`, `VideoJobWorkerResult`, khớp field và giới hạn của backend (mục 6 ý 9) |
| `backend_client.py` | `RETRY_DELAYS_SECONDS = (2, 4, 8)`; lỗi `WorkerAuthError`, `JobGoneError`, `ResultRejectedError`, `BackendUnavailableError`; `BackendClient` có `claim`, `download_source`, `submit_result`, `submit_failure`; `create_backend_client(base_url, token, transport=None, sleep=time.sleep)` |
| `worker.py` | `Outcome` (StrEnum: `idle`, `completed`, `failed`, `skipped`, `unreported`); hằng số thông báo lỗi (mục 6 ý 7); `WorkerDeps` (dataclass: `backend`, `estimator`, `rules`, `codec`, `worker_id`, `tmp_root: Path \| None = None`); `run_once(deps) -> Outcome`; `run_forever(deps, stop: threading.Event, poll_seconds: float) -> None` |
| `cli.py` | `default_worker_id() -> str`; `main(argv: list[str] \| None = None) -> int` |

Ngoài package trên:
- Test: `ai-services/tests/test_video_worker_*.py` (ví dụ `_rules`, `_fsm`, `_analyzer`, `_client`, `_loop`, `_adapters`).
- Sửa file không phải core:
  - `ai-services/.env.example`: thêm `AI_WORKER_POLL_SECONDS=5` dưới dòng `AI_WORKER_TOKEN=`, kèm comment "token ≥ 32 ký tự, trùng backend, KHÔNG commit giá trị thật";
  - `ai-services/README.md`: thêm mục ngắn "Chạy worker video" (`python -m app.video_worker [--worker-id …]`, cần `requirements-ml.txt`).

**Dùng lại, không viết lại:** `app.core.config.get_settings`, `SERVICE_ROOT`; fixture `clean_registry`. **Không** sửa `app/api/router.py`, vì worker không có route. **Không** đăng ký model vào `registry`, vì worker chạy ở tiến trình khác với API `/health` (mục 6 ý 12).

## 3. Ngoài phạm vi

- Code backend (route worker đã có ở `be-video-worker-api`); requeue hoặc dọn job kẹt ở `processing` (06 §3.3, Q10 của set-rep-tempo).
- Push notification; biểu đồ quỹ đạo thanh tạ (`ai.bar_path_points`); `ai.posture_issues` trong kết quả video. Lý do: `VideoJobWorkerResult` hiện không có các field này (Q6 của set-rep-tempo).
- Luật cho bài ngoài 6 slug của `pose-rules.json`, và luật không đo được bằng góc 3 điểm (Q1, Q3 của fe-pose-logic).
- Huấn luyện hoặc fine-tune YOLOv8-Pose; chọn GPU/CPU; chạy model thật trong CI.
- Sửa `Dockerfile`, `docker-compose.yml`; tạo service/command chạy worker trong Docker (Q1, Q2).
- Mã hoá lại video sang H.264 bằng ffmpeg (Q3).
- Song song hoá nhiều job trong một tiến trình. Mỗi tiến trình xử lý tuần tự 1 job.
- **Không sửa:**
  - file core: `app/core/*`, `app/main.py`, `app/contracts.py`, `tests/conftest.py`;
  - `requirements*.txt`, `mypy.ini`, `pytest.ini`;
  - `shared/constants/pose-rules.json`, `frontend/`, `backend/`, `docs/`, `database/`;
  - test có sẵn của ai-services, vốn PHẢI pass nguyên trạng.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/architecture/06-ai-contracts.md`: **toàn bộ**, đặc biệt §1 (worker không ghi DB), §3.1 (token, không log token), §3.2 (route, body, response `claim`, mã lỗi), §3.3 (vòng lặp, backoff, dùng chung ngưỡng), §4, §5.
- "Mô tả dự án": mục 5 Option 1B (bước 2–4, công nghệ) và mục 6 (FSM, tempo).
- `docs/features/fe-pose-logic.md`: §2.3 (định dạng JSON và bảng lỗi `path`), §2.4–§2.7 (hàm, FSM, `checkPose`, tempo), §6.
  - **Hành vi chuẩn là code TypeScript đã merge** `frontend/src/utils/pose/*.ts` (`rep-counter.ts`, `rep-zones.ts`, `rep-events.ts`, `check.ts`, `landmarks.ts`, `rules-validate.ts`, `tempo.ts`) cùng test `frontend/__tests__/fe-pose-*.test.ts`.
  - Chỗ §5 của spec fe-pose-logic lệch test jest (POSE-11 b, POSE-12 a) thì theo **test jest** (mục 6 ý 3).
- `docs/features/be-video-worker-api.md`: §2.1, §6 ý 4–8 (thứ tự kiểm tra và mã lỗi phía backend, MP4 `ftyp`, 200 MiB).
- `backend/app/schemas/video_job.py`, `backend/app/schemas/workout.py` (`RepEventInput`), `backend/app/api/v1/endpoints/video_job_worker.py`.
- `docs/features/ai-equipment-classify.md` §6 ý 5, 13 và code `app/equipment/loader.py`: mẫu adapter ultralytics nạp lười và test bằng module giả.
- `ai-services/README.md` (toàn bộ), `AGENT_RESOURCES.md` §4 (ngưỡng góc để trong file cấu hình).
- `docs/architecture/Claude_api_respone.md` §3, §4, §10: để hiểu body lỗi backend trả về. Worker phân loại theo **status code** (mục 6 ý 6).
- `docs/guides/coding-standards.md` (toàn bộ): hàm ≤ 40 dòng, ≤ 4 tham số, complexity ≤ 10, không log dữ liệu cá nhân, không nuốt exception. FSM tách thành các hàm chuyển trạng thái nhỏ như bản TypeScript.
- `docs/architecture/05-tooling-workflow.md` §10 (đặt tên test, coverage 70%).

## 5. Test cases

Mỗi dòng là một tiêu chí nghiệm thu. Flow chỉ xong khi **mọi** dòng có ít nhất một test gắn `@pytest.mark.tc("<ID>")` và tất cả các test đó pass.

Quy ước chung:
- **Cách test:** không DB, không mạng thật, không GPU, không trọng số. Không import `cv2`, `ultralytics`, `torch` thật. Gọi backend qua `httpx.MockTransport`. `sleep` được tiêm vào để ghi lại số giây chờ, không ngủ thật. Fixture và helper đặt trong file test, không sửa `conftest.py`.
- **Rule giả** (chỉ là dữ liệu test, không phải ngưỡng thật):
  - `SQ = RepRule(joint=("hip","knee","ankle"), start="extended", first_phase="eccentric", extended_deg=160, flexed_deg=100, partial_deg=130, partial_mistake_code="SQUAT_SHALLOW_DEPTH")`;
  - `CURL = RepRule(("shoulder","elbow","wrist"), "extended", "concentric", 150, 60, 100, None)`;
  - `DL = RepRule(("shoulder","hip","knee"), "flexed", "concentric", 165, 100, 130, None)`.
- **`TRUNK`** = `FormCheck(mistake_code="SQUAT_BACK_ROUNDING", joint=("shoulder","hip","knee"), min_deg=40, max_deg=None, phases=("eccentric","bottom","concentric"), severity="critical")`.
- **`SQ_RULE`** = `ExerciseRule(source="test", view="side", rep=SQ, checks=(TRUNK,))`. **`RULES_T`** = `PoseRules(version=1, min_visibility=0.5, exercises={"barbell-back-squat": SQ_RULE})`.
- **Chuỗi mẫu FSM** viết `(t_ms, angle)` và đưa lần lượt vào `counter.update(t_ms, angle)`.
- **`KP(knee_deg, trunk_deg=170.0, conf=0.9)`:** mảng `np.ndarray` `(17, 3)`, mọi độ tin cậy bằng 0, trừ vai trái (5), hông trái (11), gối trái (13), cổ chân trái (15) có độ tin cậy `conf`. Gối `(320, 300)`, cổ chân `(320, 400)`; hông đặt sao cho góc hông–gối–cổ chân bằng `knee_deg`; vai đặt sao cho góc vai–hông–gối bằng `trunk_deg`. Khoảng cách giữa các điểm là 100 px.
- **Chuỗi `SEQ16`** (fps = 10, `t_ms = i*100`), mỗi phần tử là góc gối hoặc `None` (không có người):
  - `[None, 170, 170, 150, 120, 95, 95, 120, 150, 170, 170, 150, 95, 150, 170, None]`;
  - `trunk_deg = 30` ở frame 5 và 6, các frame khác là 170.
- **Backend giả:**
  - `WT = "wt-test-" + "a" * 40`; `BASE = "http://backend.test"`;
  - `J = "3f1c2a4e-6b1d-4c3a-9e57-2d4b6f8a1c03"`;
  - `CLAIM_SQ = {"job_id": J, "set_id": 1024, "exercise_id": 10, "exercise_slug": "barbell-back-squat", "attempt_count": 1, "source_video_content_type": "video/mp4"}`;
  - `SRC = b"\x00\x00\x00\x18ftypisom" + bytes(range(256))`; `OUT_MP4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 100`.
- **`FakeCodec`:**
  - `open_source(path)` ghi lại `Path(path).read_bytes()`, rồi trả nguồn có `fps=10.0`, `width=640`, `height=480` và frame `np.zeros((480, 640, 3), np.uint8)`, số frame theo kịch bản;
  - `draw(frame, segments, rep_count)` ghi lại `(segments, rep_count)` rồi trả `frame`;
  - sink đếm số `write`, và `close()` ghi `OUT_MP4` vào path.
- **`FakeEstimator(poses)`:** `predict(frame)` trả lần lượt từng phần tử của `poses` (có thể là `None`) và đếm số lần gọi.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| AVW-01 | `load_pose_rules` (file thật) | (a) `load_pose_rules()` với đường dẫn mặc định. (b) So với `json.loads(POSE_RULES_PATH.read_text("utf-8"))`. (c) `tmp_path/"x.json"` chứa `"{khong-json"`. (d) Đường dẫn không tồn tại | (a) Không lỗi; `version == 1`; `min_visibility == 0.5`; `sorted(exercises) == ["barbell-back-squat","barbell-curl","conventional-deadlift","overhead-press","push-up","walking-lunge"]`. (b) Mọi slug: `rep.joint`, `start`, `first_phase`, ba ngưỡng, `partial_mistake_code`, và từng check (`mistake_code`, `joint`, `min_deg`, `max_deg`, `phases`, `severity`) bằng đúng giá trị JSON (`joint`/`phases` dạng tuple). `POSE_RULES_PATH` trỏ tới `<repo>/shared/constants/pose-rules.json`. (c) `PoseRulesError`, `path == ""`. (d) `FileNotFoundError` |
| AVW-02 | `validate_pose_rules` (dữ liệu sai) | Fixture hợp lệ có 1 slug `push-up`. Mỗi ca sửa một chỗ: gốc `None`; gốc `[]`; `version: 2`; `version: True`; `min_visibility: 0`; `min_visibility: True`; slug `"Push Up"`; `source: "  "`; `view: "top"`; `rep.joint` có `"hand"`; `rep.joint` dài 2; `flexed_deg = extended_deg`; `partial_deg = flexed_deg`; `extended_deg: 181`; `start: "middle"`; `first_phase: "hold"`; `partial_mistake_code: "pushup_partial"`; `checks[0]` có `min_deg` và `max_deg` đều `None`; `checks[0]` có `min_deg 120`, `max_deg 90`; `checks[0].phases: []`; `checks[0].severity: "error"` | Mỗi ca ném `PoseRulesError`, `str(err)` chứa `err.path`, `path` lần lượt là: `""`, `""`, `version`, `version`, `min_visibility`, `min_visibility`, `exercises.Push Up`, `exercises.push-up.source`, `exercises.push-up.view`, `exercises.push-up.rep.joint` (2 ca), `exercises.push-up.rep.flexed_deg`, `exercises.push-up.rep.partial_deg`, `exercises.push-up.rep.extended_deg`, `exercises.push-up.rep.start`, `exercises.push-up.rep.first_phase`, `exercises.push-up.rep.partial_mistake_code`, `exercises.push-up.checks.0`, `exercises.push-up.checks.0.min_deg`, `exercises.push-up.checks.0.phases`, `exercises.push-up.checks.0.severity`. Fixture gốc không ném lỗi. Key lạ trong fixture bị bỏ qua |
| AVW-03 | `geometry` | `angle_deg(a, (0,0), c)` với `a=(1,0)` và `c` lần lượt `(0,1)`, `(1,1)`, `(-1,0)`, `(2,0)`, `(0.1,1)`; đảo `a`/`c`; `a` trùng `b`; toạ độ `nan`; toạ độ `inf`; gần thẳng hàng `(0.1,0.2)`, `(0.2,0.4)`, `(0.3,0.6)`. `round_half_up(2.675, 2)`, `round_half_up(1000.5)`. `COCO_KEYPOINT_INDEX`. `pick_side(pose, ("hip","knee","ankle"), 0.5)` với: (a) trái 0.9, phải 0.3; (b) trái có một điểm 0.4, phải 0.6; (c) hai bên 0.49; (d) hai bên đúng 0.5; (e) mảng `(10, 3)`; (f) phải 0.9 nhưng `x` gối phải là `nan`, trái 0.8. `measure_joint(KP(90.0), ("hip","knee","ankle"), 0.5)` | Góc đúng bằng lần lượt `90`, `45`, `180`, `0`, `84.29`; đảo vẫn `90`; ba ca lỗi trả `None`; gần thẳng hàng trả đúng `180`, không bao giờ `nan`. `round_half_up(1000.5) == 1001`. Index: `shoulder (5,6)`, `elbow (7,8)`, `wrist (9,10)`, `hip (11,12)`, `knee (13,14)`, `ankle (15,16)` (trái, phải). pick_side: (a) `"left"`, (b) `"right"`, (c) `None`, (d) `"left"`, (e) `None`, (f) `"left"`. measure_joint: `side == "left"`, `angle_deg == pytest.approx(90, abs=0.01)` |
| AVW-04 | `RepCounter(SQ)`: rep đủ biên độ, hai rep (khớp POSE-07/08) | `(0,170)`, `(500,165)`, `(1000,150)`, `(2500,120)`, `(4000,95)`, `(4200,90)`, `(4500,110)`, `(5000,140)`, `(5500,165)`; tiếp theo `(6500,170)`, `(7000,150)`, `(8000,98)`, `(8300,120)`, `(9000,162)`. Gọi `reps()` sau `(5500)`, sau `(7000)` và ở cuối | Trạng thái/pha 9 mẫu đầu: `at_start/top`, `at_start/top`, `moving_out/eccentric` ×2, `at_end/bottom` ×2, `moving_back/concentric` ×2, `at_start/top`. Chỉ mẫu `(5500)` có `completed_rep.to_dict() == {"rep_no":1,"start_offset_ms":1000,"eccentric_ms":3000,"pause_bottom_ms":500,"concentric_ms":1000,"pause_top_ms":0,"min_joint_angle_deg":90,"max_joint_angle_deg":165,"is_full_rom":True}`, `rep_count 1`. `pause_top_ms` của rep 1: sau `(5500)` là `0`, sau `(7000)` là `1500`. Cuối: rep 2 = `{rep_no 2, start_offset_ms 7000, eccentric_ms 1000, pause_bottom_ms 300, concentric_ms 700, pause_top_ms 0, min 98, max 162, is_full_rom True}`. Sửa list trả về từ `reps()` không đổi lần gọi sau. Mọi field `*_ms` là `int` |
| AVW-05 | `RepCounter`: concentric trước, bắt đầu ở flexed, biên ngưỡng (khớp POSE-09/10) | (a) `CURL`: `(0,160)`, `(400,140)`, `(1200,55)`, `(1500,58)`, `(1800,80)`, `(4800,155)`. (b) `DL`: `(0,90)`, `(300,120)`, `(1300,170)`, `(2300,150)`, `(4300,95)`. (c) `phase_of` với 5 trạng thái cho `SQ` và `CURL`. (d) `SQ`: `(0,130)`, `(100,90)`, `(200,159.9)`, `(300,160)`. (e) `SQ`: `(0,170)`, `(1000,100.1)`, `(2000,100)`, `(2500,100.1)`, `(3000,100)`, `(3500,159.9)`, `(4000,160)`. (f) `SQ`: `(0,170)`, `(1000,90)`, `(2000,170)` | (a) Pha lần lượt `bottom`, `concentric`, `top`, `top`, `eccentric`, `bottom`; rep `{start_offset_ms 400, concentric_ms 800, pause_top_ms 600, eccentric_ms 3000, pause_bottom_ms 0, min 55, max 155, is_full_rom True}`. (b) Trạng thái lần lượt `at_start`, `moving_out`, `at_end`, `moving_back`, `at_start`; rep `{start_offset_ms 300, concentric_ms 1000, pause_top_ms 1000, eccentric_ms 2000, pause_bottom_ms 0, min 95, max 170}`. (c) `SQ` → `[None,"top","eccentric","bottom","concentric"]`; `CURL` → `[None,"bottom","concentric","top","eccentric"]`. (d) 3 mẫu đầu `idle`, pha `None`; mẫu 4 `at_start`. (e) Từ mẫu 2: `moving_out`, `at_end`, `moving_back`, `at_end`, `moving_back`, `at_start`; rep `{start_offset_ms 1000, eccentric_ms 1000, pause_bottom_ms 1500, concentric_ms 500, min 100, max 160, is_full_rom True}`. (f) `(1000)` là `at_end`; rep `{start_offset_ms 1000, eccentric_ms 0, pause_bottom_ms 1000, concentric_ms 0, is_full_rom True}` |
| AVW-06 | `RepCounter`: thiếu biên độ, nhiễu, mẫu lỗi, `reset`, ngưỡng sai (khớp POSE-11/12 **theo test jest**) | (a) `SQ`: `(0,170)`, `(1000,150)`, `(2000,125)`, `(2600,128)`, `(3000,165)`, `(4000,145)`, `(4500,140)`, `(5000,170)`, `(6000,150)`, `(7000,95)`, `(8000,165)`. (b) `SQ`: `(0,170)`, `(1000,130)`, `(2000,170)`. (c) `DL`: `(0,90)`, `(1000,130)`, `(2000,95)`. (d) `SQ`: `(0,None)`, `(100,170)`, `(1100,150)`, `(2100,95)`, `(2200,nan)`, `(2300,inf)`, `(2400,-0.1)`, `(2500,180.1)`, `(2000,170)`, `(3100,165)`. (e) `reset()` sau (d), rồi `(5000,170)`, `(6000,90)`, `(7000,170)`. (f) `RepCounter` với `SQ` đổi `flexed_deg=160`; `partial_deg=100`; `partial_deg=160`; `extended_deg=181`; `flexed_deg=nan` | (a) `(3000)`: rep `{rep_no 1, start_offset_ms 1000, eccentric_ms 1000, pause_bottom_ms 0, concentric_ms 1000, pause_top_ms 0, min 125, max 165, is_full_rom False}`, `partial_mistake_code "SQUAT_SHALLOW_DEPTH"`. `(5000)`: `at_start`, `completed_rep None`, `rep_count 1`. `(8000)`: rep 2 `{start_offset_ms 6000, is_full_rom True}`, `partial_mistake_code None`; `reps()[0].pause_top_ms == 3000`. (b) rep `{eccentric_ms 0, pause_bottom_ms 0, concentric_ms 1000, min 130, max 170, is_full_rom False}`. (c) rep `{concentric_ms 0, pause_top_ms 0, eccentric_ms 1000, min 95, max 130, is_full_rom False}`, `partial_mistake_code None`. (d) Mẫu `None` cho `idle`. 5 mẫu lỗi đều trả `at_end`, `completed_rep None`, `rep_count 0`. `(3100)`: rep `{start_offset_ms 1000, eccentric_ms 1000, pause_bottom_ms 1000, concentric_ms 0, min 95, max 165}`. (e) `reps() == []` sau reset; `(5000)` là `at_start`, `rep_count 0`; `(7000)` cho rep `{rep_no 1, start_offset_ms 1000}`. (f) Cả 5 ca ném `ValueError` |
| AVW-07 | `check_pose`, `summarize_tempo`, `correct_form_pct` (khớp POSE-13/14/15) | `check_pose`: rule có 2 check `[TEST_MIN_ANGLE: ("shoulder","hip","knee"), min 90, phases (eccentric, bottom, concentric), critical; TEST_MAX_ANGLE: ("shoulder","elbow","wrist"), max 90, cả 4 pha, warning]`, `min_visibility 0.5`, bên trái tin cậy 0.9, hông `(0,0)`, gối `(1,0)`, góc khuỷu dựng bằng 90. Vai trái lần lượt: (a) `(0.1,1)`, pha `eccentric`; (b) `(0,1)`; (c) như (a) với pha `top`; (d) như (a) với pha `None`; (e) mọi tin cậy 0.3; (f) như (a) và góc khuỷu 120. `summarize_tempo` với 3 rep `{3000,200,1000,300,full}`, `{2901,100,1100,300,full}`, `{2000,0,901,0,không full}` (ecc, pb, conc, pt); 2 rep có `eccentric_ms` 1000 và 1001; `[]`. `correct_form_pct` với `(0,0)`, `(10,0)`, `(3,1)`, `(3,3)`, `(2,3)`, `(-1,0)`, `(2.5,1)` | (a) Đúng 1 phần tử: `TEST_MIN_ANGLE`, `critical`, `side "left"`, `measured_angle_deg 84.29`. (b) `[]` (bằng ngưỡng không vi phạm). (c) Không có `TEST_MIN_ANGLE`. (d) `[]`. (e) `[]`. (f) Hai phần tử theo thứ tự `TEST_MIN_ANGLE`, `TEST_MAX_ANGLE` (`measured_angle_deg 120`). Tempo: `{rep_count 3, avg_eccentric_ms 2634, avg_pause_bottom_ms 100, avg_concentric_ms 1000, avg_pause_top_ms 200, time_under_tension_ms 11802, full_rom_pct 66.7}`; ca 2 rep: `avg_eccentric_ms 1001`; `[]` trả `None`. `correct_form_pct`: `None`, `100`, `66.67`, `0`; 3 ca cuối ném `ValueError` |
| AVW-08 | `PoseAnalyzer` (pipeline góc → FSM → luật → điểm → nhận xét) | (a) `PoseAnalyzer(SQ_RULE, 0.5, fps=10.0)`. Mỗi phần tử của `SEQ16` gọi `add_frame(KP(knee, trunk) hoặc None)`, rồi `finish()`. (b) `frame_time_ms(2, 30.0)`, `frame_time_ms(3, 29.97)`, `frame_time_ms(0, 10.0)`. (c) Analyzer mới, 5 frame `KP(170)` | (a) `rep_events` (`to_dict`): rep 1 `{rep_no 1, start_offset_ms 200, eccentric_ms 200, pause_bottom_ms 200, concentric_ms 200, pause_top_ms 200, min 95, max 170, is_full_rom True}`; rep 2 `{rep_no 2, start_offset_ms 1000, eccentric_ms 100, pause_bottom_ms 100, concentric_ms 100, pause_top_ms 0, min 95, max 170, is_full_rom True}`, với min/max so bằng `approx(abs=0.01)`. `correct_form_pct == 85.71` (14 frame được chấm, 2 frame vi phạm). `overall_score == 92.86`. `measured_frames == 14`. `feedback_summary == "Đếm được 2 rep (2 rep đủ biên độ). Tempo trung bình: hạ 0,2 giây, lên 0,2 giây. Lỗi tư thế: SQUAT_BACK_ROUNDING (2 khung hình)."`. `rep_count` của 16 `FrameMark`: `[0]*9 + [1]*5 + [2]*2`. Frame 0 và 15 có `segments == []`. Frame 5 và 6 có đúng 3 segment, trong đó cạnh (5,11) và (11,13) có `is_violation True`, cạnh (13,15) có `False`. Mọi frame khác có người thì không segment nào `is_violation`. (b) `67`, `100`, `0`. (c) `rep_events == []`, `overall_score is None`, `correct_form_pct == 100`, `feedback_summary == "Không đếm được rep nào. Hãy quay ngang người và giữ toàn thân trong khung hình."` |
| AVW-09 | `skeleton_segments` | (a) Pose 17 điểm, toạ độ thực (ví dụ `(10.6, 20.4)`), mọi tin cậy 0.9, `violations=[]`. (b) Như (a), với `violations` có 1 `PoseViolation` joint `("shoulder","hip","knee")`, `side "right"`. (c) Như (a), nhưng gối trái (13) tin cậy 0.3. (d) `pose=None`. (e) Như (a) với `min_visibility=0.95` | `COCO_SKELETON_EDGES == ((5,6),(5,7),(7,9),(6,8),(8,10),(5,11),(6,12),(11,12),(11,13),(13,15),(12,14),(14,16))`. (a) 12 segment theo đúng thứ tự cạnh, toạ độ là `int` làm tròn half-up (`(11, 20)`), mọi `is_violation False`. (b) Chỉ cạnh (6,12) và (12,14) có `is_violation True`. (c) 10 segment, không còn cạnh nào chứa 13. (d) `[]`. (e) `[]` |
| AVW-10 | `BackendClient.claim` | `create_backend_client(BASE, WT, transport=MockTransport(h), sleep=rec)`. Handler trả lần lượt cho từng ca: (a) `200` + `CLAIM_SQ`; (b) `204`; (c) `401` + body lỗi `unauthorized`; (d) ném `httpx.ConnectError`; (e) `200` + `{"job_id": "abc"}` | Mọi request: `POST {BASE}/api/v1/ai/video-jobs/claim`, header `X-Worker-Token == WT`, body JSON `{"worker_id": "worker-test"}`. (a) Trả `ClaimedJob` với `job_id == UUID(J)`, `exercise_slug == "barbell-back-squat"`, `set_id == 1024`. (b) `None`. (c) `WorkerAuthError`. (d) `BackendUnavailableError`, đúng 1 request, `rec == []` (claim không thử lại). (e) `BackendUnavailableError` |
| AVW-11 | `BackendClient`: thử lại và phân loại status (`download_source`, `submit_result`, `submit_failure`) | Video `tmp_path/"out.mp4"` chứa `OUT_MP4`, `R` là một `VideoJobWorkerResult` hợp lệ. (a) `submit_result`: 2 lần đầu ném `httpx.ConnectError`, lần 3 trả `200`. (b) `submit_result`: luôn `503`. (c) `submit_result` trả `409`; `404`; `422`; `401`. (d) `download_source(J, dest)`: lần 1 `httpx.ReadTimeout`, lần 2 `200` với nội dung `SRC`. (e) `download_source` trả `409`. (f) `submit_failure(J, "x")`: lần 1 `502`, lần 2 `200` | (a) 3 request, `rec == [2, 4]`. Mỗi request là `POST …/{J}/result`, multipart có part `video` (filename `result.mp4`, `Content-Type: video/mp4`, nội dung đúng bằng `OUT_MP4` ở **mọi** lần thử) và part `result` có JSON bằng `R.model_dump(mode="json")`. (b) 4 request, `rec == [2, 4, 8]`, rồi ném `BackendUnavailableError`. (c) Lần lượt `JobGoneError`, `JobGoneError`, `ResultRejectedError`, `WorkerAuthError`; mỗi ca đúng 1 request, `rec == []`. (d) `dest.read_bytes() == SRC`, `rec == [2]`. (e) `JobGoneError`. (f) Body JSON `{"error_message": "x"}`, `rec == [2]`. Mọi request có `X-Worker-Token == WT` |
| AVW-12 | `run_once`: thành công trọn vòng | Backend giả: claim `200 CLAIM_SQ`; `GET …/{J}/source-video` trả `200` `SRC` (`video/mp4`); `POST …/{J}/result` ghi lại request rồi trả `200` `{"id": J, "status": "completed"}`. `deps = WorkerDeps(backend, FakeEstimator([KP… theo SEQ16]), RULES_T, FakeCodec(16 frame), "worker-test", tmp_root=tmp_path)` | `run_once(deps) == Outcome.completed`. Đúng 3 request theo thứ tự claim, source-video, result; không gọi `failure`. `FakeCodec` đã đọc đúng `SRC`. Estimator được gọi 16 lần; sink nhận 16 frame, mở với `fps 10.0`, kích thước `(640, 480)`. Part `video` có nội dung `OUT_MP4`. Part `result` parse ra dict có **đúng** 6 key `model_name`, `model_version`, `overall_score`, `correct_form_pct`, `feedback_summary`, `rep_events` (không có `result_video_media_id`); `model_name == "yolov8_pose"`, `model_version == "8.2.0"`, các giá trị còn lại bằng đúng AVW-08 (a); `VideoJobWorkerResult.model_validate(...)` không lỗi. Sau khi chạy, `tmp_path` không còn file hay thư mục con |
| AVW-13 | `run_once`: các nhánh báo `failure` và bỏ qua | Mỗi ca dùng claim `200`; ca (a) dùng `204`. (a) Claim `204`. (b) `exercise_slug = "goblet-squat"` (không có luật). (c) `FakeCodec.open_source` ném `VideoDecodeError`. (d) Nguồn có 0 frame. (e) Estimator luôn trả `None`. (f) Estimator ném `RuntimeError("chi tiet noi bo C:/secret")`. (g) Source-video trả `409`. (h) Như (b) nhưng `failure` trả `409` | (a) `Outcome.idle`, đúng 1 request. (b) `Outcome.failed`; `failure` có body `{"error_message": "Bài tập này chưa hỗ trợ phân tích video bằng AI"}`; **không** gọi source-video; estimator 0 lần gọi. (c), (d) `Outcome.failed`, `error_message == "Không giải mã được video"`. (e) `Outcome.failed`, `error_message == "Không phát hiện người trong video"`, không gọi `result`. (f) `Outcome.failed`, `error_message == "Lỗi xử lý video, vui lòng thử lại"`; body request không chứa `secret`, `RuntimeError`, `Traceback`. (g) `Outcome.skipped`, không gọi `failure` hay `result`. (h) `Outcome.skipped`. Mọi ca: không gọi `result` (trừ khi đã ghi khác ở trên), và `tmp_path` rỗng sau khi chạy |
| AVW-14 | `run_once`: lỗi khi báo kết quả | Như AVW-12, nhưng `result` trả: (a) `422` → `failure` `200`; (b) `409`; (c) luôn `httpx.ConnectError`; (d) `401` | (a) `Outcome.failed`; `failure` có `error_message == "Kết quả phân tích không hợp lệ"`. (b) `Outcome.skipped`, không gọi `failure`. (c) `Outcome.unreported`; 4 request `result`, `sleep` ghi `[2, 4, 8]`, không gọi `failure`. (d) Ném `WorkerAuthError` ra ngoài `run_once`. Mọi ca: `tmp_path` rỗng sau khi chạy |
| AVW-15 | `run_forever` | `monkeypatch` `worker.run_once` bằng hàm trả hoặc ném lần lượt: `idle`, `completed`, `BackendUnavailableError()`, `skipped`, `idle`. Hàm này set `stop` ở lần gọi thứ 5. `stop` là `threading.Event` có `wait` được bọc để ghi lại tham số. Ca 2: `run_once` ném `WorkerAuthError` ngay lần đầu | Ca 1: `run_once` được gọi đúng 5 lần. `wait` được gọi với `poll_seconds` sau lần 1 (`idle`), lần 3 (lỗi mạng) và lần 5; **không** gọi sau `completed` và `skipped`. Hàm trả về bình thường. Ca 2: `WorkerAuthError` lan ra, `run_once` chỉ được gọi 1 lần |
| AVW-16 | `cli.main` | `monkeypatch` `get_settings()` (đối tượng thật, `setattr`), cùng `cli.load_pose_rules`, `cli.load_pose_estimator`, `cli.create_backend_client`, `cli.run_forever` bằng spy. (a) `AI_WORKER_TOKEN = ""`. (b) `ENVIRONMENT = "production"`, token `"k" * 31`. (c) Token `WT`, `load_pose_rules` ném `PoseRulesError("x", path="version")`. (d) Token `WT`, `load_pose_estimator` ném `ImportError("No module named 'ultralytics'")`. (e) Token `WT`, mọi thứ hợp lệ, `main(["--worker-id", "worker-07"])`. (f) Như (e), `run_forever` ném `WorkerAuthError`. (g) `default_worker_id()` | (a), (b) `main([]) == 2`; không gọi `load_pose_rules`, `load_pose_estimator`, `create_backend_client`. (c) `2`, không nạp model. (d) `1`, không gọi `run_forever`. (e) `0`; `create_backend_client` nhận `(get_settings().BACKEND_URL, WT, …)`; `run_forever` nhận `deps.worker_id == "worker-07"`, `deps.rules` là kết quả spy, `isinstance(deps.codec, OpenCvCodec)`, `poll_seconds == get_settings().AI_WORKER_POLL_SECONDS`. (f) `2`. (g) Chuỗi 1–100 ký tự. Ở mọi ca, `caplog.text` không chứa `WT` hay `"k" * 31` |
| AVW-17 | `load_yolo_pose` (module `ultralytics` giả), `load_pose_estimator`, không import nặng | `monkeypatch.setitem(sys.modules, "ultralytics", fake)`; `FakeYOLO(weights)` ghi `weights`. `predict(frame, **kw)` ghi `kw` và trả `[SimpleNamespace(keypoints=SimpleNamespace(data=T(kp)), boxes=SimpleNamespace(xywh=T(box)))]`; `T(arr).cpu().numpy()` trả `arr`. (a) 2 người: `box = [[0,0,50,50],[0,0,100,200]]`, `kp` shape `(2,17,3)`. (b) 0 người (`kp` shape `(0,17,3)`). (c) `keypoints=None`. (d) `MODELS_DIR = tmp_path`, có file `tmp_path/"pose"/"yolov8n-pose.pt"`; rồi xoá file đó. (e) Duyệt `ast` mọi `.py` trong `app/video_worker/` | (a) `predict` trả mảng `(17, 3)` bằng `kp[1]` (người có hộp lớn nhất); `kw["verbose"] is False`; `FakeYOLO.instances == ["w.pt"]` khi gọi `load_yolo_pose("w.pt")`. (b), (c) `None`. (d) Lần đầu nạp với `str(tmp_path/"pose"/"yolov8n-pose.pt")`, sau khi xoá thì nạp với `"yolov8n-pose.pt"`. (e) Mọi `Import`/`ImportFrom` có gói gốc thuộc {`ultralytics`, `torch`, `torchvision`, `cv2`} đều nằm trong `FunctionDef`. Không file nào import `app.api` |
| AVW-18 | `OpenCvCodec` (module `cv2` giả) | `monkeypatch.setitem(sys.modules, "cv2", fake_cv2)`, có `VideoCapture`, `CAP_PROP_FPS`, `CAP_PROP_FRAME_WIDTH`, `CAP_PROP_FRAME_HEIGHT`, `VideoWriter`, `VideoWriter_fourcc`, `line`, `circle`, `putText`, `FONT_HERSHEY_SIMPLEX`, `LINE_AA`, đều ghi lại lời gọi. (a) `isOpened()` False. (b) FPS `0`. (c) FPS `30`, `read()` trả 2 frame rồi `(False, None)`. (d) `open_sink(p, 30.0, (640, 480))`, `write` 2 lần, rồi `close()`. (e) Writer có `isOpened()` False. (f) `draw(frame, [Segment((1,2),(3,4),True), Segment((5,6),(7,8),False)], 3)` | (a), (b) `open_source` ném `VideoDecodeError`. (c) `fps == 30.0`, `frames()` yield đúng 2 frame, capture được `release()`. (d) `VideoWriter_fourcc` gọi với `("m","p","4","v")`; `VideoWriter(str(p), <fourcc>, 30.0, (640, 480))`; 2 lần `write`; `release()` khi `close`. (e) `VideoEncodeError`. (f) `line` được gọi 2 lần với điểm `(1,2)-(3,4)` màu `(0,0,255)` và `(5,6)-(7,8)` màu `(0,255,0)`; `putText` có text `"Rep: 3"`; trả về frame |
| AVW-19 | Hợp đồng với backend (`schemas.py`) | (a) Đọc bằng `ast` các file `Path(__file__).resolve().parents[2] / "backend/app/schemas/video_job.py"` và `…/workout.py`, lấy tên field có annotation của `VideoJobWorkerResult`, `ClaimedVideoJobResponse`, `RepEventInput`. (b) Validate: mẫu `_SAMPLE_WORKER_RESULT` của backend (gõ lại trong test); `overall_score 101`; `correct_form_pct -1`; `feedback_summary` 2001 ký tự; `model_version` 51 ký tự; rep_no `[1, 3]`; rep có `min_joint_angle_deg 120`, `max 90`; `eccentric_ms -1` | (a) `set(VideoJobWorkerResult.model_fields)`, `set(ClaimedJob.model_fields)`, `set(RepEventInput.model_fields)` bằng đúng tập field tương ứng của backend. (b) Mẫu hợp lệ; mỗi ca còn lại ném `pydantic.ValidationError` |
| AVW-20 | Log không lộ bí mật và dữ liệu | `caplog.set_level(logging.DEBUG)`. Chạy kịch bản AVW-12, AVW-13 (f) và AVW-14 (c) | Ở mọi ca, `caplog.text` không chứa `WT`, `repr(SRC)`, `repr(OUT_MP4)` hay `"ftypisom"`. Có ít nhất một bản ghi chứa `J` và tên outcome (`completed`/`failed`/`unreported`). Ca AVW-14 (c) có bản ghi mức ≥ `WARNING` |

## 6. Quyết định đã chốt / trả lời câu hỏi của agent

**Đã chốt (kèm căn cứ):**

1. **Không có endpoint trong ai-services, nên không có TC 401/403 cho endpoint.**
   - Danh mục ghi `routes: []`. 06 §3 mô tả worker là bên gọi backend. Quy tắc "không đăng nhập → 401, thiếu permission → 403" của doc 05 §10 áp dụng cho endpoint, nên không áp dụng ở đây.
   - Phía worker vẫn kiểm việc xử lý `401` của backend (AVW-10, 11, 14, 15, 16).
   - Module không phát ra `error.code` nào. Mã backend trả về (`unauthorized`, `not_found`, `conflict`, `validation_error`, `service_unavailable`) đều đã đăng ký ở `Claude_api_respone.md` §10.
2. **Một nguồn ngưỡng** (06 §3.3). Worker đọc `shared/constants/pose-rules.json` lúc khởi động qua `load_pose_rules()`, không chép JSON vào `ai-services/`. `validate_pose_rules` cài lại đúng bảng §2.3 của fe-pose-logic, với cùng `path` lỗi. Riêng Python: `bool` không được coi là số (`True` không hợp lệ cho `version`/`min_visibility`/ngưỡng). Key lạ bị bỏ qua.
3. **FSM, luật, tempo trùng bản TypeScript.**
   - `RepCounter`, `phase_of`, `check_pose`, `summarize_tempo`, `correct_form_pct` cài lại đúng hành vi của `frontend/src/utils/pose/*.ts`:
     - `t0` là mẫu hợp lệ đầu tiên, kể cả khi đang `idle`;
     - mẫu không hợp lệ hoặc lùi thời gian bị bỏ qua;
     - `leaveO` được ghi lại khi nảy ở đáy;
     - `tTurn` là mẫu cực trị **đầu tiên**;
     - nhiễu quay về S đặt `pauseS` của rep cuối về 0;
     - đi thẳng O→S trong một mẫu thì `leaveO = enterS`.
   - Spec fe-pose-logic §5 POSE-11 (b) và POSE-12 (a) ghi số lệch §2.5. Test jest đã chốt theo §2.5 (người dùng chọn phương án A ngày 28/11/2026), nên AVW-06 lấy số của test jest.
   - Lỗi ngưỡng ở Python ném `ValueError` (tương ứng `RangeError` của JS).
   - Làm tròn dùng `round_half_up(x, d) = math.floor(x * 10**d + 0.5) / 10**d`, khớp `Math.round` của JS. KHÔNG dùng `round()` của Python, vì hàm này làm tròn kiểu ngân hàng (banker's rounding).
4. **Khớp và toạ độ.**
   - YOLOv8-Pose trả keypoint COCO-17 theo pixel, kèm độ tin cậy. Độ tin cậy đóng vai `visibility` của MediaPipe, ngưỡng là `min_visibility` của JSON. Vì vậy không cần đổi toạ độ chuẩn hoá sang pixel.
   - Chỉ số khớp theo COCO: vai 5/6, khuỷu 7/8, cổ tay 9/10, hông 11/12, gối 13/14, cổ chân 15/16 (fe-pose-logic §6 ý 5).
   - Chọn bên trái/phải bằng `pick_side` như bản TS: độ tin cậy nhỏ nhất của 3 điểm, bằng nhau thì chọn trái.
   - Góc đo 2D.
   - Nhiều người trong frame thì lấy người có hộp bao (`boxes.xywh`) lớn nhất.
5. **Pipeline phân tích** (`PoseAnalyzer`, xử lý một lượt theo từng frame, không giữ cả video trong bộ nhớ):
   - `t_ms = frame_time_ms(i, fps) = int(round_half_up(i * 1000 / fps))`.
   - Mỗi frame:
     - `measure_joint(rep.joint)`, ra `angle` hoặc `None`;
     - `RepCounter.update(t_ms, angle)`;
     - `phase = update.phase`;
     - nếu có pose, góc rep đo được và `phase` khác `None` thì frame được **chấm**: chạy `check_pose(rule, pose, phase, min_visibility)`, có ≥ 1 vi phạm thì frame tính là **vi phạm**, và đếm từng `mistake_code`;
     - `FrameMark` gồm `skeleton_segments(pose, min_visibility, violations)` và `rep_count` sau update.
   - `measured_frames` là số frame đo được góc rep. Bằng 0 thì là "không phát hiện người".
   - `rep_events` lấy từ `counter.reps()`.
   - `correct_form_pct = correct_form_pct(chấm, vi phạm)`, khớp `numeric(5,2)`. Không frame nào được chấm thì là `None`.
   - `overall_score`:
     - không có rep, hoặc `correct_form_pct is None`, thì là `None`;
     - ngược lại tính theo phần trăm × 100 (số nguyên) để tất định: `cf = round_half_up(10000 * (chấm − vi phạm) / chấm)`, `rom = round_half_up(10000 * số rep đủ biên độ / số rep)`, `overall_score = round_half_up((cf + rom) / 2) / 100`;
     - căn cứ: Mô tả mục 5 1B "điểm số tổng quan (ví dụ: 85/100)", 06 §3.3 "chấm `overall_score`, `correct_form_pct` trên thang [0, 100]". Công thức là giả định tự chốt (Q4).
   - `feedback_summary` (`build_feedback`), tiếng Việt, tất định, ≤ 2000 ký tự:
     - 0 rep: `"Không đếm được rep nào. Hãy quay ngang người và giữ toàn thân trong khung hình."`;
     - ngược lại: `"Đếm được {n} rep ({full} rep đủ biên độ). Tempo trung bình: hạ {E} giây, lên {C} giây."`. `E`/`C` lấy từ `avg_eccentric_ms`/`avg_concentric_ms` của `summarize_tempo`, định dạng `t = (ms + 50) // 100` rồi `f"{t // 10},{t % 10}"`;
     - tiếp theo là `" Lỗi tư thế: CODE (k khung hình), …."` (sắp `k` giảm dần, rồi `CODE` tăng dần), hoặc `" Không phát hiện lỗi tư thế."`.
     - Dùng `mistake_code` vì ai-services không có tên lỗi tiếng Việt (tên nằm ở `catalog.exercise_mistakes`, ai-services không được vào DB). Xem Q5.
6. **Client backend** (`backend_client.py`, httpx sync):
   - Header `X-Worker-Token` đặt một lần trong `httpx.Client(headers=…)`. Path ghép từ `BACKEND_URL` + `/api/v1/ai/video-jobs`.
   - Timeout: 10 giây cho `claim`/`failure`; 300 giây cho tải video và gửi kết quả.
   - Phân loại theo **status code**:
     - `401` → `WorkerAuthError`;
     - `404`/`409` → `JobGoneError`;
     - `422` → `ResultRejectedError`;
     - `httpx.TransportError` hoặc `≥ 500` → thử lại;
     - status khác, hoặc JSON `claim` sai schema → `BackendUnavailableError`, không thử lại.
   - **Thử lại** (06 §3.3: tối đa 3 lần, backoff 2, 4, 8 giây) áp dụng cho `download_source`, `submit_result`, `submit_failure`: tối đa 4 lần gửi, chờ lần lượt `RETRY_DELAYS_SECONDS`. Mỗi lần gửi kết quả mở lại file video. Hết lượt thì ném `BackendUnavailableError`.
   - `claim` **không** thử lại: claim không idempotent, nếu gửi lại có thể làm job kẹt ở `processing`. Lỗi claim được xử lý ở vòng lặp, chờ `poll_seconds`.
   - Tải video gốc bằng `client.stream(...)`, ghi thẳng ra file.
7. **Vòng lặp** (`worker.run_once`), theo 06 §3.3:
   1. `claim`. Nhận `None` thì trả `idle`.
   2. Bài không có trong `rules.exercises` thì gửi `failure` ngay, không tải video.
   3. Tạo `tempfile.TemporaryDirectory(dir=deps.tmp_root)`, tải về `source.mp4`, phân tích, vẽ (`codec.draw`), ghi `result.mp4` qua sink. Thư mục tạm luôn được xoá, kể cả khi lỗi.
   4. Gửi `result`, với `VideoJobWorkerResult(model_name=MODEL_NAME, model_version=MODEL_VERSION, overall_score, correct_form_pct, feedback_summary, rep_events)`.

   Thông báo `failure` cố định, ngắn, không lộ stack trace (06 §3.3):

   | Hằng số | Nội dung | Khi nào |
   |---|---|---|
   | `MSG_UNSUPPORTED_EXERCISE` | `"Bài tập này chưa hỗ trợ phân tích video bằng AI"` | Bài không có luật |
   | `MSG_DECODE_FAILED` | `"Không giải mã được video"` | `VideoDecodeError` hoặc video 0 frame |
   | `MSG_NO_PERSON` | `"Không phát hiện người trong video"` | `measured_frames == 0` |
   | `MSG_INVALID_RESULT` | `"Kết quả phân tích không hợp lệ"` | `result` bị backend trả `422` |
   | `MSG_INTERNAL` | `"Lỗi xử lý video, vui lòng thử lại"` | Mọi exception khác trong lúc phân tích hoặc render, kể cả `VideoEncodeError` |

   Với `MSG_INTERNAL`: log bằng `logger.exception` kèm `job_id`, không nuốt exception (coding-standards §4).

   Outcome:
   - `JobGoneError` ở source/result/failure → `skipped`;
   - `BackendUnavailableError` khi gửi result/failure → `unreported` (job kẹt `processing`, Q10 của set-rep-tempo);
   - `WorkerAuthError` → lan ra ngoài.
8. **`run_forever` và CLI.**
   - `run_forever` lặp tới khi `stop` được set. Sau `idle` hoặc `BackendUnavailableError` thì gọi `stop.wait(poll_seconds)`; sau `completed`/`failed`/`skipped`/`unreported` thì nhận job kế tiếp ngay. `WorkerAuthError` lan ra.
   - `cli.main`:
     - token rỗng, hoặc dưới 32 ký tự khi `ENVIRONMENT != "development"`, thì trả `2` mà không làm gì khác (06 §3.1: tối thiểu 32 ký tự; worker không chạy được nếu thiếu token);
     - `PoseRulesError`/`OSError` khi đọc luật → `2`;
     - nạp model lỗi → `1`;
     - `WorkerAuthError` → `2`;
     - `KeyboardInterrupt` → `0`.
   - `--worker-id` mặc định `f"{socket.gethostname()}-{os.getpid()}"`, cắt còn 100 ký tự (khớp `ClaimVideoJobRequest` 1–100).
   - Không thêm biến vào `Settings`, vì `config.py` là file core. Chỉ dùng `BACKEND_URL`, `AI_WORKER_TOKEN`, `AI_WORKER_POLL_SECONDS`, `ENVIRONMENT`, `MODELS_DIR` đã có.
9. **Hợp đồng dữ liệu.**
   - `schemas.py` chép đúng field và giới hạn của backend:
     - `RepEventInput`: `rep_no > 0`; `*_ms ≥ 0`; góc trong [0, 180]; `max ≥ min`;
     - `VideoJobWorkerResult`: `model_name`/`model_version` 1–50 ký tự; điểm trong [0, 100]; `feedback_summary` ≤ 2000; `rep_events` ≤ 1000, `rep_no` liên tục từ 1;
     - `ClaimedJob`: 6 key của 06 §3.2.
   - Đặt ở `app/video_worker/schemas.py` chứ không ở `app/contracts.py`, vì `contracts.py` là file core (Q6). AVW-19 giữ đồng bộ với backend bằng `ast`.
   - `MODEL_NAME = "yolov8_pose"`, `MODEL_VERSION = "8.2.0"`, trùng `DEFAULT_MODEL_*` của backend và phiên bản `ultralytics==8.2.0` trong `requirements-ml.txt`.
10. **Model và video.**
    - `load_yolo_pose` import `ultralytics` **trong hàm** (README ai-services). Gọi `predict(frame, verbose=False)`, lấy `keypoints.data` và `boxes.xywh` qua `.cpu().numpy()`.
    - `load_pose_estimator()` dùng `MODELS_DIR/"pose"/DEFAULT_WEIGHTS` nếu file tồn tại; nếu không thì dùng `DEFAULT_WEIGHTS` (ultralytics tự tải lần đầu, Q2).
    - `OpenCvCodec` import `cv2` trong hàm:
      - đọc bằng `VideoCapture`; FPS không hữu hạn hoặc ≤ 0 thì ném `VideoDecodeError`;
      - ghi bằng `VideoWriter` fourcc `mp4v`. File ra có hộp `ftyp` nên qua được kiểm tra của backend;
      - vẽ cạnh vi phạm màu đỏ `(0,0,255)`, cạnh thường màu xanh `(0,255,0)` (BGR), chấm khớp bằng `circle`, chữ `"Rep: {n}"` bằng `putText`.
    - Model thật và OpenCV thật **chưa được kiểm thử trong CI**. Owner cần chạy thử với `requirements-ml.txt`.
11. **Bảo mật và log** (06 §3.1, §5; coding-standards §4).
    - KHÔNG log token, byte video, đường dẫn file tạm hay nội dung `result`.
    - Chỉ log `job_id`, slug bài, outcome, số rep, tên lớp exception.
    - Thông báo `failure` không chứa chi tiết exception.
12. **Không đăng ký `registry`, không sửa router.** Worker là tiến trình riêng nên `/health` của API không phản ánh được trạng thái worker. Đăng ký `required=True` còn có thể làm `/health` trả `503` sai. Theo dõi tình trạng worker: Q7.
13. **Không thêm thư viện, không sửa core.**
    - `httpx`, `numpy`, `pydantic`, `pydantic-settings` đã có trong `requirements.txt`; `ultralytics`, `opencv-python-headless` đã có trong `requirements-ml.txt`.
    - Không cần sửa `mypy.ini`, vì đã bỏ qua `cv2.*` và `ultralytics.*`.
    - Nếu thấy bắt buộc phải sửa core thì dừng lại và báo.
14. **Test.**
    - Tên test theo `test_<hành_động>_<điều_kiện>_<kết_quả>`.
    - Mọi test chạy được không cần mạng hay thư viện nặng.
    - AVW-01 và AVW-19 đọc file ngoài `ai-services/` bằng `Path(__file__).resolve().parents[2]`, giống AIEC-10.
    - Đối với `float` thì dùng `pytest.approx` khi TC ghi `approx`; các trường hợp còn lại so khớp chính xác.

**Câu hỏi mở (gửi nhóm; không chặn flow, flow làm theo quyết định ở trên):**

- **Q1.** `Dockerfile` của ai-services chỉ `COPY . .` trong thư mục `ai-services/`, nên image không có `shared/constants/pose-rules.json`, và worker sẽ thoát với mã `2`. Chọn cách nào: (a) đổi build context sang gốc repo; (b) mount `shared/` vào container; (c) thêm biến `POSE_RULES_PATH` vào `Settings` (file core, ai-core owner)?
- **Q2.** Chưa có service/command chạy worker trong `docker-compose.yml` (`python -m app.video_worker`, cùng `AI_WORKER_TOKEN` với backend; trùng Q7 của be-video-worker-api). Nên tải sẵn `yolov8n-pose.pt` vào `models/pose/` để lần chạy đầu không cần mạng. Ai cập nhật?
- **Q3.** OpenCV bản pip chỉ ghi được `mp4v` (MPEG-4 Part 2). Trình phát trên điện thoại (`fe-video-analysis`) có thể không phát được codec này. Có cần mã hoá lại sang H.264 bằng `ffmpeg` (Dockerfile đã cài) trước khi gửi không? Nếu làm thì cần thêm bước ở worker và kiểm thử thật.
- **Q4.** Xác nhận công thức `overall_score = trung bình(% frame đúng form, % rep đủ biên độ)`, và định nghĩa "frame được chấm" (có người, đo được góc rep, FSM khác `idle`). Bài không có `checks` (`conventional-deadlift`, `walking-lunge`) sẽ luôn có `correct_form_pct = 100`.
- **Q5.** `feedback_summary` đang liệt kê `mistake_code` (ví dụ `SQUAT_BACK_ROUNDING`) vì ai-services không có tên lỗi tiếng Việt. Có muốn backend gửi kèm tên lỗi trong response `claim` (sửa 06 §3.2 và `ClaimedVideoJobResponse`), hoặc frontend tự đổi mã sang tên, không?
- **Q6.** Đề xuất chuyển `ClaimedJob`, `RepEventInput`, `VideoJobWorkerResult` vào `app/contracts.py` (file core) để đúng 06 §4. Đồng thời sửa 06 §4 vì đang ghi sai đường dẫn `ai-services/src/common/contracts.py` (Q4 của ai-equipment-classify).
- **Q7.** Có cần cơ chế báo worker còn sống (heartbeat, file trạng thái, hoặc trường trong `/health`) không? Hiện chỉ theo dõi được qua log.
- **Q8.** YOLO chạy trên CPU với mọi frame có thể chậm với video dài. Có cần giới hạn độ dài video, hoặc bỏ bớt frame khi phân tích (vẫn vẽ mọi frame) không? Bỏ frame sẽ làm tempo kém chính xác hơn.
