"""Dựng cấu hình CustomJobSpec Vertex AI, lệnh `gcloud` và trích job ID (spec §2.4)."""

import json
import math
import re
import shlex
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.eval.pose_data.errors import EvalConfigError

ULTRALYTICS_VERSION = "8.2.0"
NUMPY_VERSION = "1.26.4"
OPENCV_HEADLESS_VERSION = "4.10.0.84"

DEFAULT_DATASET_ZIP = "penn_fitness.zip"
DEFAULT_MODEL = "yolov8n-pose.pt"
MAX_TIMEOUT_HOURS = 24.0
SECONDS_PER_HOUR = 3600

_JOB_ID_PATTERN = re.compile(r"projects/[^/\s]+/locations/[^/\s]+/customJobs/(\d+)")


@dataclass(frozen=True)
class VertexJobConfig:
    """Tham số cấu hình job Vertex AI; không đặt giá trị mặc định cho vùng, máy, GPU, image hay bucket."""

    region: str | None = None
    machine_type: str | None = None
    accelerator_type: str | None = None
    accelerator_count: int | None = None
    image_uri: str | None = None
    bucket: str | None = None
    run_name: str | None = None
    timeout_hours: float | None = None
    dataset_zip: str = DEFAULT_DATASET_ZIP
    model: str = DEFAULT_MODEL
    train_args: Sequence[str] = ()


def _require_str(value: str | None, field_name: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise EvalConfigError(f'thiếu trường bắt buộc: "{field_name}"')
    return value.strip()


def _require_accelerator_count(value: int | None) -> int:
    if value is None:
        raise EvalConfigError('thiếu trường bắt buộc: "accelerator_count"')
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise EvalConfigError(f'trường "accelerator_count" phải là số nguyên >= 1, nhận {value!r}')
    return value


def _is_valid_timeout_hours(value: object) -> bool:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    return math.isfinite(value) and 0 < value <= MAX_TIMEOUT_HOURS


def _require_timeout_seconds(value: float | None) -> int:
    if value is None:
        raise EvalConfigError('thiếu trường bắt buộc: "timeout_hours"')
    if not _is_valid_timeout_hours(value):
        raise EvalConfigError(
            f'trường "timeout_hours" phải nằm trong khoảng (0, {int(MAX_TIMEOUT_HOURS)}], nhận {value!r}'
        )
    seconds = int(round(value * SECONDS_PER_HOUR))
    if seconds < 1:
        raise EvalConfigError(f'trường "timeout_hours" quá nhỏ sau khi quy đổi giây: {value!r}')
    return seconds


def _build_train_script(
    bucket: str,
    run_name: str,
    cfg: VertexJobConfig,
) -> str:
    dataset_zip = _require_str(cfg.dataset_zip, "dataset_zip")
    model = _require_str(cfg.model, "model")
    # Gỡ `opencv-python` để tránh lỗi thiếu `libGL` trong image Vertex AI không có GUI.
    script = (
        f"pip install --no-cache-dir ultralytics=={ULTRALYTICS_VERSION} numpy=={NUMPY_VERSION}"
        " && pip uninstall -y opencv-python"
        f" && pip install --no-cache-dir opencv-python-headless=={OPENCV_HEADLESS_VERSION}"
        f" && python /gcs/{bucket}/code/train.py"
        f" --data /gcs/{bucket}/datasets/{dataset_zip}"
        f" --model /gcs/{bucket}/weights/{model}"
        f" --output-dir /gcs/{bucket}/runs/{run_name}"
    )
    if cfg.train_args:
        extra = " ".join(shlex.quote(arg) for arg in cfg.train_args)
        return f"{script} {extra}"
    return script


def build_job_spec(cfg: VertexJobConfig) -> dict[str, Any]:
    """Kiểm cấu hình và dựng CustomJobSpec cho Vertex AI theo đúng thứ tự khoá spec §2.4."""
    _require_str(cfg.region, "region")
    machine_type = _require_str(cfg.machine_type, "machine_type")
    accelerator_type = _require_str(cfg.accelerator_type, "accelerator_type")
    accelerator_count = _require_accelerator_count(cfg.accelerator_count)
    image_uri = _require_str(cfg.image_uri, "image_uri")
    bucket = _require_str(cfg.bucket, "bucket")
    run_name = _require_str(cfg.run_name, "run_name")
    timeout_seconds = _require_timeout_seconds(cfg.timeout_hours)
    script = _build_train_script(bucket, run_name, cfg)

    return {
        "workerPoolSpecs": [
            {
                "machineSpec": {
                    "machineType": machine_type,
                    "acceleratorType": accelerator_type,
                    "acceleratorCount": accelerator_count,
                },
                "replicaCount": 1,
                "containerSpec": {
                    "imageUri": image_uri,
                    "command": ["bash", "-c"],
                    "args": [script],
                },
            }
        ],
        "scheduling": {
            "timeout": f"{timeout_seconds}s",
        },
    }


def write_job_config(spec: Mapping[str, Any], path: Path) -> Path:
    """Ghi CustomJobSpec ra tệp JSON (tương thích YAML cho `gcloud --config`, không cần PyYAML)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f"{json.dumps(spec, indent=2)}\n", encoding="utf-8", newline="\n")
    return path


def gcloud_command(cfg: VertexJobConfig, config_path: Path | str) -> list[str]:
    """Trả danh sách tham số lệnh `gcloud ai custom-jobs create` (chỉ sinh lệnh, không thực thi)."""
    region = _require_str(cfg.region, "region")
    run_name = _require_str(cfg.run_name, "run_name")
    return [
        "gcloud",
        "ai",
        "custom-jobs",
        "create",
        f"--region={region}",
        f"--display-name={run_name}",
        f"--config={config_path}",
    ]


def parse_job_id(text: str) -> str | None:
    """Trích phần số đầu tiên của `projects/.../locations/.../customJobs/<id>` từ đầu ra `gcloud`."""
    match = _JOB_ID_PATTERN.search(text)
    return match.group(1) if match is not None else None
