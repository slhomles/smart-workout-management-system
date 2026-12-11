"""Dựng hồ sơ C8 `sw-run/v1` cho phiên fine-tune gồm metadata job và checksum `best.pt` (spec §2.5)."""

import json
import math
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.eval.pose_accuracy.manifest import (
    ManifestEnv,
    ModelFile,
    RunInputs,
    build_run_manifest,
    read_git_state,
)
from app.eval.pose_accuracy.runners import SHA12_LEN, build_model_id
from app.eval.pose_data.errors import EvalConfigError
from app.eval.pose_data.paths import REPO_ROOT
from app.eval.pose_data.registry import sha256_file
from app.video_worker.pose_model import MODEL_VERSION

JOB_PROVIDERS: tuple[str, ...] = ("local", "vertex", "colab", "kaggle")
BEST_WEIGHTS_NAME = "best.pt"
TRAIN_SUMMARY_NAME = "train-summary.json"
RUN_MANIFEST_NAME = "run-manifest.json"
SECONDS_PER_HOUR = 3600.0

_EXCLUDED_TRAIN_ARGS: frozenset[str] = frozenset({"output_dir", "work_dir", "print_cli"})
_TRAIN_ARG_ORDER: tuple[str, ...] = (
    "data",
    "model",
    "epochs",
    "patience",
    "imgsz",
    "batch",
    "lr0",
    "freeze",
    "seed",
)


@dataclass(frozen=True)
class JobInfo:
    """Thông tin hạ tầng, thời lượng và đơn giá của một lần huấn luyện để nhúng vào trường `job` của C8."""

    provider: str
    job_id: str | None = None
    region: str | None = None
    machine_type: str | None = None
    accelerator_type: str | None = None
    accelerator_count: int | None = None
    image_uri: str | None = None
    started_at: str | None = None
    finished_at: str | None = None
    duration_s: float | None = None
    price_per_hour_usd: float | None = None


def _validate_non_negative_number(value: float | None, field_name: str) -> float | None:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise EvalConfigError(f'trường "{field_name}" phải là số >= 0, nhận {value!r}')
    if not math.isfinite(value) or value < 0:
        raise EvalConfigError(f'trường "{field_name}" phải là số hữu hạn >= 0, nhận {value!r}')
    return float(value)


def _validate_accelerator_count(value: int | None) -> int | None:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise EvalConfigError(f'trường "accelerator_count" phải là số nguyên >= 1, nhận {value!r}')
    return value


def _compute_est_cost_usd(
    price_per_hour_usd: float | None,
    duration_s: float | None,
) -> float | None:
    if price_per_hour_usd is None or duration_s is None:
        return None
    return round(price_per_hour_usd * duration_s / SECONDS_PER_HOUR, 2)


def job_payload(job: JobInfo) -> dict[str, Any]:
    """Kiểm hợp lệ và chuyển `JobInfo` thành dict đúng thứ tự khoá của trường `job` trong C8."""
    if job.provider not in JOB_PROVIDERS:
        allowed = ", ".join(JOB_PROVIDERS)
        raise EvalConfigError(f'provider không hợp lệ: "{job.provider}" (cho phép: {allowed})')
    accelerator_count = _validate_accelerator_count(job.accelerator_count)
    duration_s = _validate_non_negative_number(job.duration_s, "duration_s")
    price_per_hour = _validate_non_negative_number(job.price_per_hour_usd, "price_per_hour_usd")
    est_cost_usd = _compute_est_cost_usd(price_per_hour, duration_s)

    return {
        "provider": job.provider,
        "job_id": job.job_id,
        "region": job.region,
        "machine_type": job.machine_type,
        "accelerator_type": job.accelerator_type,
        "accelerator_count": accelerator_count,
        "image_uri": job.image_uri,
        "started_at": job.started_at,
        "finished_at": job.finished_at,
        "duration_s": duration_s,
        "price_per_hour_usd": price_per_hour,
        "est_cost_usd": est_cost_usd,
    }


def _load_train_summary(run_dir: Path) -> dict[str, Any]:
    summary_path = run_dir / TRAIN_SUMMARY_NAME
    if not summary_path.is_file():
        raise EvalConfigError(f'không tìm thấy {TRAIN_SUMMARY_NAME} tại "{run_dir}"')
    try:
        loaded = json.loads(summary_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise EvalConfigError(f'không đọc được {TRAIN_SUMMARY_NAME} tại "{run_dir}": {exc}') from exc
    if not isinstance(loaded, dict):
        raise EvalConfigError(f'{TRAIN_SUMMARY_NAME} phải là JSON object tại "{run_dir}"')
    return loaded


def _verify_best_weights(run_dir: Path, summary: Mapping[str, Any]) -> ModelFile:
    best_path = run_dir / BEST_WEIGHTS_NAME
    if not best_path.is_file():
        raise EvalConfigError(f'không tìm thấy {BEST_WEIGHTS_NAME} tại "{run_dir}"')
    actual_sha = sha256_file(best_path)
    expected_sha = summary.get("weights_sha256")
    if not isinstance(expected_sha, str) or expected_sha != actual_sha:
        raise EvalConfigError(
            f"mã băm {BEST_WEIGHTS_NAME} không khớp {TRAIN_SUMMARY_NAME}: "
            f"thực tế {actual_sha[:SHA12_LEN]}, summary {expected_sha!r}"
        )
    # Dùng đúng quy ước `model_id` của YoloRunner (`<stem>@<MODEL_VERSION>+<sha12>`) để khớp dự đoán C3.
    model_id = build_model_id(best_path.stem, MODEL_VERSION, actual_sha[:SHA12_LEN])
    return ModelFile(model_id=model_id, file_name=BEST_WEIGHTS_NAME, sha256=actual_sha)


def _extract_train_args(summary: Mapping[str, Any]) -> Mapping[str, Any]:
    raw_args = summary.get("args")
    if raw_args is None:
        return {}
    if not isinstance(raw_args, Mapping):
        raise EvalConfigError(f'trường "args" trong {TRAIN_SUMMARY_NAME} phải là JSON object')
    return raw_args


def _ordered_arg_keys(train_args: Mapping[str, Any]) -> list[str]:
    known = [key for key in _TRAIN_ARG_ORDER if key in train_args]
    extras = sorted(key for key in train_args if key not in _TRAIN_ARG_ORDER)
    return known + extras


def _build_train_argv(train_args: Mapping[str, Any]) -> tuple[str, ...]:
    tokens = ["train.py"]
    for key in _ordered_arg_keys(train_args):
        value = train_args[key]
        if key in _EXCLUDED_TRAIN_ARGS or value is None:
            continue
        tokens.extend((f"--{key.replace('_', '-')}", str(value)))
    return tuple(tokens)


def build_job_manifest(
    run_dir: Path,
    job: JobInfo,
    env: ManifestEnv | None = None,
) -> dict[str, Any]:
    """Dựng hồ sơ C8 `sw-run/v1` cho thư mục kết quả fine-tune, tái sử dụng `pose_accuracy.manifest`."""
    summary = _load_train_summary(run_dir)
    model_entry = _verify_best_weights(run_dir, summary)
    train_args = _extract_train_args(summary)
    raw_seed = train_args.get("seed", 0)
    seed = 0 if raw_seed is None else raw_seed
    resolved_env = (
        env if env is not None else ManifestEnv(git_state=lambda: read_git_state(REPO_ROOT))
    )
    inputs = RunInputs(
        run_id=run_dir.name,
        argv=_build_train_argv(train_args),
        seed=seed,
        datasets=(),
        models=(model_entry,),
        job=job_payload(job),
    )
    return build_run_manifest(inputs, resolved_env)


def write_job_manifest(run_dir: Path, manifest: Mapping[str, Any]) -> Path:
    """Ghi hồ sơ C8 `run-manifest.json` vào `run_dir` theo định dạng UTF-8 giữ nguyên thứ tự khoá."""
    output_path = run_dir / RUN_MANIFEST_NAME
    output_path.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(manifest, indent=2, ensure_ascii=False, sort_keys=False)
    output_path.write_text(f"{serialized}\n", encoding="utf-8", newline="\n")
    return output_path
