"""Unit test cho bộ dựng job Vertex AI và hồ sơ job C8 (PFTN-07, PFTN-09)."""

import dataclasses
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath, PureWindowsPath
from typing import Any

import pytest

from app.eval.finetune.job_manifest import (
    JobInfo,
    build_job_manifest,
    job_payload,
    write_job_manifest,
)
from app.eval.finetune.vertex_job import (
    VertexJobConfig,
    build_job_spec,
    gcloud_command,
    parse_job_id,
    write_job_config,
)
from app.eval.pose_accuracy.manifest import RUN_SCHEMA, GitState, ManifestEnv
from app.eval.pose_data.errors import EvalConfigError

EXPECTED_RUN_KEYS = [
    "schema",
    "run_id",
    "created_at",
    "git_sha",
    "git_dirty",
    "command",
    "seed",
    "datasets",
    "models",
    "libs",
    "hardware",
    "job",
]

EXPECTED_JOB_KEYS = [
    "provider",
    "job_id",
    "region",
    "machine_type",
    "accelerator_type",
    "accelerator_count",
    "image_uri",
    "started_at",
    "finished_at",
    "duration_s",
    "price_per_hour_usd",
    "est_cost_usd",
]

REQUIRED_STR_FIELDS = (
    "region",
    "machine_type",
    "accelerator_type",
    "image_uri",
    "bucket",
    "run_name",
)

REQUIRED_FIELDS = (
    "region",
    "machine_type",
    "accelerator_type",
    "accelerator_count",
    "image_uri",
    "bucket",
    "run_name",
    "timeout_hours",
)


def _sample_vertex_config() -> VertexJobConfig:
    return VertexJobConfig(
        region="us-central1",
        machine_type="g2-standard-8",
        accelerator_type="NVIDIA_L4",
        accelerator_count=1,
        image_uri="us-docker.pkg.dev/x/y:z",
        bucket="b",
        run_name="ft-01",
        timeout_hours=2.5,
        train_args=("--epochs", "5"),
    )


def _fake_env() -> ManifestEnv:
    fixed_time = datetime(2026, 12, 11, 3, 5, 0, tzinfo=timezone.utc)
    return ManifestEnv(git_state=lambda: GitState("abc", False), clock=lambda: fixed_time)


def _prepare_run_dir(
    tmp_path: Path,
    *,
    run_id: str = "ft-run-01",
    summary_sha_override: str | None = None,
) -> tuple[Path, str]:
    run_dir = tmp_path / run_id
    run_dir.mkdir(parents=True, exist_ok=True)
    best_bytes = b"fake-yolov8-pose-finetuned-weights"
    (run_dir / "best.pt").write_bytes(best_bytes)
    actual_sha = hashlib.sha256(best_bytes).hexdigest()
    summary: dict[str, Any] = {
        "created_at": "2026-12-11T03:00:00Z",
        "ultralytics": "8.2.0",
        "torch": "2.3.0",
        "cuda_available": True,
        "gpu_name": "NVIDIA L4",
        "epochs_run": 50,
        "best_epoch": 38,
        "best_fitness": 0.87,
        "weights_sha256": actual_sha if summary_sha_override is None else summary_sha_override,
        "args": {
            "data": "/gcs/b/datasets/penn_fitness.zip",
            "output_dir": "/gcs/b/runs/ft-run-01",
            "model": "/gcs/b/weights/yolov8n-pose.pt",
            "epochs": 50,
            "patience": 10,
            "imgsz": 640,
            "batch": 32,
            "lr0": 0.002,
            "freeze": 10,
            "seed": 0,
            "work_dir": "/tmp/yolo_work",
            "print_cli": False,
        },
    }
    (run_dir / "train-summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return run_dir, actual_sha


# --- PFTN-07: build_job_spec, write_job_config, gcloud_command ----------------------------------------------------


@pytest.mark.tc("PFTN-07")
@pytest.mark.parametrize("field_name", REQUIRED_FIELDS)
def test_build_job_spec_missing_required_field_raises_with_field_name(field_name: str) -> None:
    cfg = dataclasses.replace(_sample_vertex_config(), **{field_name: None})

    with pytest.raises(EvalConfigError) as exc_info:
        build_job_spec(cfg)

    assert field_name in str(exc_info.value)


@pytest.mark.tc("PFTN-07")
@pytest.mark.parametrize("field_name", REQUIRED_STR_FIELDS)
@pytest.mark.parametrize("blank_value", ["", "   "])
def test_build_job_spec_blank_string_field_raises_with_field_name(
    field_name: str,
    blank_value: str,
) -> None:
    cfg = dataclasses.replace(_sample_vertex_config(), **{field_name: blank_value})

    with pytest.raises(EvalConfigError) as exc_info:
        build_job_spec(cfg)

    assert field_name in str(exc_info.value)


@pytest.mark.tc("PFTN-07")
@pytest.mark.parametrize("bad_timeout", [0, -1.0, 25, 24.5, float("nan"), float("inf"), True])
def test_build_job_spec_out_of_range_timeout_raises_config_error(bad_timeout: Any) -> None:
    cfg = dataclasses.replace(_sample_vertex_config(), timeout_hours=bad_timeout)

    with pytest.raises(EvalConfigError) as exc_info:
        build_job_spec(cfg)

    assert "timeout_hours" in str(exc_info.value)


@pytest.mark.tc("PFTN-07")
@pytest.mark.parametrize("bad_count", [0, -1, True])
def test_build_job_spec_invalid_accelerator_count_raises_config_error(bad_count: Any) -> None:
    cfg = dataclasses.replace(_sample_vertex_config(), accelerator_count=bad_count)

    with pytest.raises(EvalConfigError) as exc_info:
        build_job_spec(cfg)

    assert "accelerator_count" in str(exc_info.value)


@pytest.mark.tc("PFTN-07")
def test_build_job_spec_full_config_matches_vertex_custom_job_schema() -> None:
    cfg = _sample_vertex_config()
    expected_script = (
        "pip install --no-cache-dir ultralytics==8.2.0 numpy==1.26.4"
        " && pip uninstall -y opencv-python"
        " && pip install --no-cache-dir opencv-python-headless==4.10.0.84"
        " && python /gcs/b/code/train.py"
        " --data /gcs/b/datasets/penn_fitness.zip"
        " --model /gcs/b/weights/yolov8n-pose.pt"
        " --output-dir /gcs/b/runs/ft-01"
        " --epochs 5"
    )
    expected = {
        "workerPoolSpecs": [
            {
                "machineSpec": {
                    "machineType": "g2-standard-8",
                    "acceleratorType": "NVIDIA_L4",
                    "acceleratorCount": 1,
                },
                "replicaCount": 1,
                "containerSpec": {
                    "imageUri": "us-docker.pkg.dev/x/y:z",
                    "command": ["bash", "-c"],
                    "args": [expected_script],
                },
            }
        ],
        "scheduling": {"timeout": "9000s"},
    }

    spec = build_job_spec(cfg)

    assert spec == expected
    assert list(spec) == ["workerPoolSpecs", "scheduling"]
    pool = spec["workerPoolSpecs"][0]
    assert list(pool) == ["machineSpec", "replicaCount", "containerSpec"]
    assert list(pool["machineSpec"]) == ["machineType", "acceleratorType", "acceleratorCount"]
    assert list(pool["containerSpec"]) == ["imageUri", "command", "args"]


@pytest.mark.tc("PFTN-07")
def test_build_job_spec_boundary_timeout_and_empty_train_args() -> None:
    cfg = dataclasses.replace(_sample_vertex_config(), timeout_hours=24, train_args=())

    spec = build_job_spec(cfg)
    script = spec["workerPoolSpecs"][0]["containerSpec"]["args"][0]

    assert spec["scheduling"]["timeout"] == "86400s"
    assert script.endswith("--output-dir /gcs/b/runs/ft-01")


@pytest.mark.tc("PFTN-07")
def test_gcloud_command_and_write_job_config_roundtrip(tmp_path: Path) -> None:
    cfg = _sample_vertex_config()
    spec = build_job_spec(cfg)
    config_path = tmp_path / "vertex-job.json"

    written = write_job_config(spec, config_path)
    cmd = gcloud_command(cfg, config_path)

    assert written == config_path
    raw_text = config_path.read_text(encoding="utf-8")
    assert raw_text.endswith("\n")
    assert json.loads(raw_text) == spec
    assert cmd == [
        "gcloud",
        "ai",
        "custom-jobs",
        "create",
        "--region=us-central1",
        "--display-name=ft-01",
        f"--config={config_path}",
    ]


@pytest.mark.tc("PFTN-07")
def test_gcloud_command_missing_region_or_run_name_raises(tmp_path: Path) -> None:
    config_path = tmp_path / "vertex-job.json"
    with pytest.raises(EvalConfigError, match="region"):
        gcloud_command(dataclasses.replace(_sample_vertex_config(), region=None), config_path)
    with pytest.raises(EvalConfigError, match="run_name"):
        gcloud_command(dataclasses.replace(_sample_vertex_config(), run_name=""), config_path)


# --- PFTN-09: parse_job_id, job_payload, build_job_manifest, write_job_manifest -----------------------------------


def _sample_vertex_job() -> JobInfo:
    return JobInfo(
        provider="vertex",
        job_id="123456",
        region="us-central1",
        machine_type="g2-standard-8",
        accelerator_type="NVIDIA_L4",
        accelerator_count=1,
        image_uri="us-docker.pkg.dev/x/y:z",
        started_at="2026-12-11T01:00:00Z",
        finished_at="2026-12-11T03:00:00Z",
        duration_s=7200.0,
        price_per_hour_usd=0.98,
    )


@pytest.mark.tc("PFTN-09")
def test_parse_job_id_extracts_numeric_id_and_handles_missing_match() -> None:
    gcloud_output = (
        "Using endpoint [https://us-central1-aiplatform.googleapis.com/]\n"
        "CustomJob [projects/123/locations/us-central1/customJobs/123456] is submitted successfully.\n"
        "Your job is still active.\n"
    )

    assert parse_job_id(gcloud_output) == "123456"
    assert parse_job_id("no custom job id in this output") is None
    assert parse_job_id("projects/123/locations/us-central1/customJobs/not-a-number") is None


@pytest.mark.tc("PFTN-09")
def test_build_job_manifest_valid_run_builds_c8_and_computes_est_cost(tmp_path: Path) -> None:
    run_dir, actual_sha = _prepare_run_dir(tmp_path)

    result = build_job_manifest(run_dir, _sample_vertex_job(), env=_fake_env())

    assert list(result) == EXPECTED_RUN_KEYS
    assert (result["schema"], result["run_id"], result["seed"], result["datasets"]) == (
        RUN_SCHEMA,
        "ft-run-01",
        0,
        [],
    )
    assert (result["git_sha"], result["git_dirty"], result["created_at"]) == (
        "abc",
        False,
        "2026-12-11T03:05:00Z",
    )
    assert result["models"] == [
        {
            "model_id": f"best@8.2.0+{actual_sha[:12]}",
            "file_name": "best.pt",
            "sha256": actual_sha,
        }
    ]
    assert list(result["job"]) == EXPECTED_JOB_KEYS
    assert (result["job"]["provider"], result["job"]["job_id"], result["job"]["est_cost_usd"]) == (
        "vertex",
        "123456",
        1.96,
    )


@pytest.mark.tc("PFTN-09")
def test_build_job_manifest_sanitizes_command_and_writes_json_file(tmp_path: Path) -> None:
    run_dir, _ = _prepare_run_dir(tmp_path)
    job = JobInfo(provider="local", duration_s=600.0)

    result = build_job_manifest(run_dir, job, env=_fake_env())
    written_path = write_job_manifest(run_dir, result)

    command = result["command"]
    excluded_flags = {"--output-dir", "--work-dir", "--print-cli"}
    assert command[0] == "train.py"
    assert excluded_flags.isdisjoint(command)
    has_abs_path = any(
        PurePosixPath(tok).is_absolute() or PureWindowsPath(tok).is_absolute() for tok in command
    )
    assert not has_abs_path
    assert result["job"]["est_cost_usd"] is None
    assert written_path == run_dir / "run-manifest.json"
    assert json.loads(written_path.read_text(encoding="utf-8")) == result


@pytest.mark.tc("PFTN-09")
def test_build_job_manifest_rejects_mismatched_sha_and_missing_files(tmp_path: Path) -> None:
    valid_job = JobInfo(provider="vertex", duration_s=100.0, price_per_hour_usd=1.0)
    mismatch_dir, _ = _prepare_run_dir(tmp_path, run_id="ft-mismatch", summary_sha_override="0" * 64)
    with pytest.raises(EvalConfigError):
        build_job_manifest(mismatch_dir, valid_job, env=_fake_env())

    missing_summary_dir = tmp_path / "ft-no-summary"
    missing_summary_dir.mkdir()
    (missing_summary_dir / "best.pt").write_bytes(b"weights")
    with pytest.raises(EvalConfigError):
        build_job_manifest(missing_summary_dir, valid_job, env=_fake_env())

    corrupt_dir = tmp_path / "ft-corrupt"
    corrupt_dir.mkdir()
    (corrupt_dir / "best.pt").write_bytes(b"weights")
    (corrupt_dir / "train-summary.json").write_text("{not-json", encoding="utf-8")
    with pytest.raises(EvalConfigError):
        build_job_manifest(corrupt_dir, valid_job, env=_fake_env())

    missing_best_dir, _ = _prepare_run_dir(tmp_path, run_id="ft-no-best")
    (missing_best_dir / "best.pt").unlink()
    with pytest.raises(EvalConfigError):
        build_job_manifest(missing_best_dir, valid_job, env=_fake_env())


@pytest.mark.tc("PFTN-09")
@pytest.mark.parametrize(
    "bad_job",
    [
        JobInfo(provider="aws"),
        JobInfo(provider="vertex", price_per_hour_usd=-0.5, duration_s=10.0),
        JobInfo(provider="vertex", price_per_hour_usd=0.5, duration_s=-10.0),
        JobInfo(provider="vertex", accelerator_count=0),
        JobInfo(provider="vertex", accelerator_count=True),
    ],
)
def test_job_payload_rejects_invalid_provider_cost_and_accelerator(bad_job: JobInfo) -> None:
    with pytest.raises(EvalConfigError):
        job_payload(bad_job)
