"""Unit test cho model card, CLI fine-tune và notebook Colab (PFTN-08, PFTN-12)."""

import hashlib
import json
import shlex
import subprocess
import urllib.request
from pathlib import Path
from typing import Any

import pytest

from app.eval.finetune import cli
from app.eval.finetune.model_card import MISSING, render_model_card
from app.eval.finetune.vertex_job import VertexJobConfig, build_job_spec, gcloud_command
from app.eval.pose_accuracy.manifest import GitState
from app.eval.pose_accuracy.metrics_schema import METRICS_SCHEMA, parse_metrics
from app.eval.pose_data.joints import SW12
from app.eval.pose_data.paths import dataset_dirs
from app.eval.pose_data.records import write_jsonl
from tests.pose_accuracy_fixtures import make_gt, torso_100_gt_joints

NOTEBOOK_PATH = Path(__file__).resolve().parents[1] / "notebooks" / "finetune_yolov8_pose_colab.ipynb"
SAMPLE_SHA256 = hashlib.sha256(b"fake-best-weights").hexdigest()
EXPECTED_SECTIONS = (
    "## Mô tả",
    "## Mục đích sử dụng",
    "## Dữ liệu huấn luyện",
    "## Cấu hình huấn luyện",
    "## Chỉ số trước/sau",
    "## Chi phí và phần cứng",
    "## Giấy phép",
    "## Hạn chế",
)


def _sample_vertex_cfg() -> VertexJobConfig:
    return VertexJobConfig(
        region="us-central1",
        machine_type="g2-standard-8",
        accelerator_type="NVIDIA_L4",
        accelerator_count=1,
        image_uri="us-docker.pkg.dev/vertex-ai/training/pytorch-gpu.2-3.py310:latest",
        bucket="sw-pose-bucket",
        run_name="yolov8n-ft-01",
        timeout_hours=5.0,
    )


def _sample_summary(weights_sha: str = SAMPLE_SHA256) -> dict[str, Any]:
    return {
        "created_at": "2026-12-11T03:00:00Z",
        "ultralytics": "8.2.0",
        "torch": "2.3.0",
        "cuda_available": True,
        "gpu_name": "NVIDIA L4",
        "epochs_run": 50,
        "best_epoch": 38,
        "best_fitness": 0.8712,
        "weights_sha256": weights_sha,
        "args": {
            "data": "/gcs/sw-pose-bucket/datasets/penn_fitness.zip",
            "model": "yolov8n-pose.pt",
            "epochs": 50,
            "patience": 10,
            "imgsz": 640,
            "batch": 32,
            "lr0": 0.002,
            "freeze": 10,
            "seed": 0,
        },
    }


def _sample_job_manifest(weights_sha: str = SAMPLE_SHA256) -> dict[str, Any]:
    return {
        "schema": "sw-run/v1",
        "run_id": "yolov8n-ft-01",
        "created_at": "2026-12-11T03:10:00Z",
        "models": [
            {
                "model_id": f"best@8.2.0+{weights_sha[:12]}",
                "file_name": "best.pt",
                "sha256": weights_sha,
            }
        ],
        "job": {
            "provider": "vertex",
            "job_id": "123456",
            "region": "us-central1",
            "machine_type": "g2-standard-8",
            "accelerator_type": "NVIDIA_L4",
            "accelerator_count": 1,
            "image_uri": "us-docker.pkg.dev/vertex-ai/training/pytorch-gpu.2-3.py310:latest",
            "started_at": "2026-12-11T01:00:00Z",
            "finished_at": "2026-12-11T03:00:00Z",
            "duration_s": 7200.0,
            "price_per_hour_usd": 0.98,
            "est_cost_usd": 1.96,
        },
    }


def _ci(val: float | None) -> dict[str, float | None]:
    return {"value": val, "lo": val, "hi": val}


def _make_c7_metrics(
    dataset: str,
    pck_torso: float | None,
    pck_bbox: float | None,
    nme_torso: float | None,
) -> dict[str, Any]:
    split = "test" if dataset == "penn_action" else "val"
    protocol = "full_frame" if dataset == "penn_action" else "gt_crop"
    pck_block = {
        "torso": {"0.05": _ci(0.5), "0.1": _ci(0.7), "0.2": _ci(pck_torso)},
        "bbox": {"0.05": _ci(0.5), "0.1": _ci(0.7), "0.2": _ci(pck_bbox)},
    }
    payload: dict[str, Any] = {
        "schema": METRICS_SCHEMA,
        "model_id": "yolov8n-pose@8.2.0+abcdef012345",
        "dataset": dataset,
        "split": split,
        "condition": "clean",
        "protocol": protocol,
        "n_videos": 10,
        "n_frames": 100,
        "n_excluded_torso": 0,
        "detection_rate": _ci(0.99),
        "pck": pck_block,
        "pck_detected": pck_block,
        "pck_fliptol": pck_block,
        "n_flipped_frames": 0,
        "pdj": _ci(0.85),
        "pck_per_joint": {
            "torso": {"0.2": {j: pck_torso for j in SW12}},
            "bbox": {"0.2": {j: pck_bbox for j in SW12}},
        },
        "nme": {"torso": _ci(nme_torso), "bbox": _ci(0.05)},
        "nme_per_joint": {"torso": {j: nme_torso for j in SW12}},
        "strata": [],
        "angles": [],
        "latency_ms": {"p50": 10.0, "p95": 15.0, "mean": 11.0, "n": 90, "warmup_excluded": 10},
    }
    return parse_metrics(payload)


def _forbid_io(*_args: Any, **_kwargs: Any) -> Any:
    raise AssertionError("cấm gọi subprocess hoặc mạng trong test")


def _vertex_cli_args(cfg: VertexJobConfig, out_path: Path) -> list[str]:
    return [
        "vertex-job",
        "--region", str(cfg.region),
        "--machine-type", str(cfg.machine_type),
        "--accelerator-type", str(cfg.accelerator_type),
        "--accelerator-count", str(cfg.accelerator_count),
        "--image-uri", str(cfg.image_uri),
        "--bucket", str(cfg.bucket),
        "--run-name", str(cfg.run_name),
        "--timeout-hours", str(cfg.timeout_hours),
        "--out", str(out_path),
    ]


# --- PFTN-08: gcloud_command, script trong spec, cli vertex-job và các lệnh CLI ------------------------------


@pytest.mark.tc("PFTN-08")
def test_vertex_job_cli_writes_config_and_prints_gcloud_without_network_or_subprocess(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setattr(subprocess, "run", _forbid_io)
    monkeypatch.setattr(subprocess, "Popen", _forbid_io)
    monkeypatch.setattr(urllib.request, "urlopen", _forbid_io)

    cfg = _sample_vertex_cfg()
    out_path = tmp_path / "vertex-job.json"
    cmd = gcloud_command(cfg, out_path)
    assert cmd == [
        "gcloud", "ai", "custom-jobs", "create",
        f"--region={cfg.region}", f"--display-name={cfg.run_name}", f"--config={out_path}",
    ]

    rc = cli.main(_vertex_cli_args(cfg, out_path))
    stdout = capsys.readouterr().out.strip()
    loaded = json.loads(out_path.read_text(encoding="utf-8"))
    script = loaded["workerPoolSpecs"][0]["containerSpec"]["args"][0]

    assert rc == cli.EXIT_OK
    assert loaded == build_job_spec(cfg)
    assert stdout == shlex.join(cmd)
    for token in (
        "ultralytics==8.2.0",
        "pip uninstall -y opencv-python",
        f"/gcs/{cfg.bucket}/code/train.py",
        f"/gcs/{cfg.bucket}/datasets/{cfg.dataset_zip}",
        f"/gcs/{cfg.bucket}/weights/{cfg.model}",
        f"/gcs/{cfg.bucket}/runs/{cfg.run_name}",
    ):
        assert token in script


@pytest.mark.tc("PFTN-08")
def test_vertex_job_cli_missing_required_field_returns_exit_code_2(tmp_path: Path) -> None:
    out_path = tmp_path / "missing.json"
    argv = [
        "vertex-job",
        "--region", "us-central1",
        "--accelerator-type", "NVIDIA_L4",
        "--accelerator-count", "1",
        "--image-uri", "us-docker.pkg.dev/x/y:z",
        "--bucket", "b",
        "--run-name", "r1",
        "--timeout-hours", "1",
        "--out", str(out_path),
    ]
    assert cli.main(argv) == cli.EXIT_CONFIG_ERROR
    assert not out_path.exists()


def _prepare_manifest_run_dir(tmp_path: Path) -> Path:
    run_dir = tmp_path / "ft-run-01"
    run_dir.mkdir()
    best_bytes = b"fake-best-weights"
    (run_dir / "best.pt").write_bytes(best_bytes)
    summary = _sample_summary(hashlib.sha256(best_bytes).hexdigest())
    (run_dir / "train-summary.json").write_text(json.dumps(summary), encoding="utf-8")
    return run_dir


@pytest.mark.tc("PFTN-08")
def test_cli_manifest_parses_gcloud_output_and_writes_run_manifest(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    run_dir = _prepare_manifest_run_dir(tmp_path)
    gcloud_log = tmp_path / "gcloud.txt"
    gcloud_log.write_text(
        "CustomJob [projects/99/locations/us-central1/customJobs/123456] submitted.\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(
        "app.eval.finetune.job_manifest.read_git_state",
        lambda _root: GitState("deadbeef", False),
    )

    rc = cli.main([
        "manifest", "--run-dir", str(run_dir), "--provider", "vertex",
        "--gcloud-output", str(gcloud_log), "--region", "us-central1",
        "--machine-type", "g2-standard-8", "--accelerator-type", "NVIDIA_L4",
        "--accelerator-count", "1", "--price-per-hour", "0.98", "--duration-s", "7200",
    ])
    written = run_dir / "run-manifest.json"
    payload = json.loads(written.read_text(encoding="utf-8"))

    assert (rc, payload["job"]["job_id"], payload["job"]["est_cost_usd"]) == (cli.EXIT_OK, "123456", 1.96)
    assert str(written) in capsys.readouterr().out


@pytest.mark.tc("PFTN-08")
def test_cli_manifest_rejects_missing_job_id_in_gcloud_output(tmp_path: Path) -> None:
    run_dir = _prepare_manifest_run_dir(tmp_path)
    bad_log = tmp_path / "bad_gcloud.txt"
    bad_log.write_text("no job id here\n", encoding="utf-8")
    rc = cli.main([
        "manifest", "--run-dir", str(run_dir), "--provider", "vertex", "--gcloud-output", str(bad_log),
    ])
    assert rc == cli.EXIT_CONFIG_ERROR


@pytest.mark.tc("PFTN-08")
def test_cli_export_yolo_and_model_card_end_to_end(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    rec = make_gt(torso_100_gt_joints(), video_id="0001", frame_idx=0, split="train")
    gt_path = dataset_dirs(tmp_path, "penn_action").gt_file("train")
    write_jsonl(gt_path, [rec])
    img_path = tmp_path / rec.image_path
    img_path.parent.mkdir(parents=True, exist_ok=True)
    img_path.write_bytes(b"\xff\xd8\xff\xd9")

    rc_export = cli.main([
        "export-yolo", "--data-dir", str(tmp_path), "--fitness-only",
        "--stride", "1", "--val-frac", "0.0", "--seed", "0", "--zip",
    ])
    assert rc_export == cli.EXIT_OK
    assert (tmp_path / "yolo" / "penn_fitness" / "data.yaml").is_file()
    assert (tmp_path / "yolo" / "penn_fitness.zip").is_file()
    assert "penn_fitness" in capsys.readouterr().out

    before_path = tmp_path / "before.json"
    before_path.write_text(
        json.dumps(_make_c7_metrics("penn_action", 0.8123, 0.8456, 0.0912)),
        encoding="utf-8",
    )
    card_out = tmp_path / "model-card.md"
    rc_card = cli.main(["model-card", "--before", str(before_path), "--out", str(card_out)])
    assert rc_card == cli.EXIT_OK
    assert "0.8123" in card_out.read_text(encoding="utf-8")

    bad_c7 = tmp_path / "bad_c7.json"
    bad_c7.write_text('{"schema": "invalid"}', encoding="utf-8")
    assert cli.main(["model-card", "--before", str(bad_c7), "--out", str(card_out)]) == cli.EXIT_CONTRACT_ERROR


# --- PFTN-12: render_model_card và notebook Colab ------------------------------------------------------------


@pytest.mark.tc("PFTN-12")
def test_render_model_card_full_data_includes_all_sections_sha_license_and_metrics() -> None:
    before = [
        _make_c7_metrics("penn_action", 0.7812, 0.8123, 0.1145),
        _make_c7_metrics("coco_val2017", 0.8901, 0.9012, 0.0721),
    ]
    after = [
        _make_c7_metrics("penn_action", 0.8654, 0.8912, 0.0834),
        _make_c7_metrics("coco_val2017", 0.8845, 0.8950, 0.0740),
    ]
    card = render_model_card(_sample_summary(), before, after, _sample_job_manifest())

    positions = [card.index(heading) for heading in EXPECTED_SECTIONS]
    metrics_section = card[card.index("## Chỉ số trước/sau"):card.index("## Chi phí và phần cứng")]
    required_card_tokens = (SAMPLE_SHA256, "AGPL-3.0", "Penn Action", "học thuật", "g2-standard-8", "NVIDIA_L4", "1.96")
    required_metric_tokens = (
        "0.7812", "0.8654", "0.8123", "0.8912", "0.1145", "0.0834", "0.8901", "0.8845",
        "Kiểm tra quên trên COCO",
    )

    assert positions == sorted(positions)
    assert MISSING not in metrics_section
    assert all(token in card for token in required_card_tokens)
    assert all(token in metrics_section for token in required_metric_tokens)


def _metrics_table_rows(card: str) -> list[str]:
    section = card[card.index("## Chỉ số trước/sau"):card.index("## Chi phí và phần cứng")]
    return [
        line for line in section.splitlines()
        if line.startswith("|") and "---" not in line and "Chỉ số" not in line
    ]


@pytest.mark.tc("PFTN-12")
def test_render_model_card_missing_metrics_after_and_sha_fallback() -> None:
    before_penn = _make_c7_metrics("penn_action", 0.7500, 0.8000, 0.1200)
    card = render_model_card(None, before_penn, None, _sample_job_manifest())
    table_rows = _metrics_table_rows(card)
    after_cells = [row.strip("|").split("|")[2].strip() for row in table_rows]

    assert SAMPLE_SHA256 in card
    assert len(table_rows) == 4
    assert after_cells == [MISSING, MISSING, MISSING, MISSING]


@pytest.mark.tc("PFTN-12")
def test_render_model_card_all_none_inputs_renders_all_sections_with_placeholder() -> None:
    empty_card = render_model_card(None, None, None, None)
    missing_headings = [h for h in EXPECTED_SECTIONS if h not in empty_card]
    assert missing_headings == []
    assert MISSING in empty_card


def _code_cells(notebook: dict[str, Any]) -> list[dict[str, Any]]:
    return [cell for cell in notebook["cells"] if cell["cell_type"] == "code"]


@pytest.mark.tc("PFTN-12")
def test_colab_notebook_is_valid_nbformat4_without_outputs_or_tokens() -> None:
    raw_text = NOTEBOOK_PATH.read_text(encoding="utf-8")
    notebook = json.loads(raw_text)
    cells = _code_cells(notebook)
    outputs = [cell["outputs"] for cell in cells]
    exec_counts = [cell["execution_count"] for cell in cells]
    forbidden = ("ghp_", "AIza", "-----BEGIN")

    assert (notebook["nbformat"], notebook["nbformat_minor"] >= 4) == (4, True)
    assert len(cells) >= 4
    assert outputs == [[]] * len(cells)
    assert exec_counts == [None] * len(cells)
    assert not any(tok in raw_text for tok in forbidden)


@pytest.mark.tc("PFTN-12")
def test_colab_notebook_contains_required_gpu_install_and_train_cells() -> None:
    notebook = json.loads(NOTEBOOK_PATH.read_text(encoding="utf-8"))
    combined = "\n".join("".join(cell["source"]) for cell in _code_cells(notebook))
    required = ("nvidia-smi", "ultralytics==8.2.0", "opencv-python", "opencv-python-headless==4.10.0.84", "train.py")
    missing = [snippet for snippet in required if snippet not in combined]
    assert missing == []
