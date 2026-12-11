"""Hàm kiểm các khối con của hợp đồng C7 `sw-metrics/v1` (khớp, phân tầng, góc, độ trễ)."""

from typing import Any

from app.eval.pose_accuracy.contract_checks import (
    NONNEG_BOUNDS,
    UNIT_BOUNDS,
    expect_bool,
    expect_ci,
    expect_named_values,
    expect_nullable_number,
    expect_nullable_pair,
    expect_nullable_str,
)
from app.eval.pose_accuracy.keypoint_frames import (
    NORMALIZERS,
    PCK_PER_JOINT_KEY,
    PCK_THRESHOLD_KEYS,
)
from app.eval.pose_data.checks import (
    expect_int,
    expect_list,
    expect_object,
    expect_str,
    require_key,
)
from app.eval.pose_data.joints import SW12


def parse_pck_matrix(value: object, path: str) -> dict[str, dict[str, dict[str, float | None]]]:
    """Kiểm ma trận PCK `{torso|bbox: {"0.05"|"0.1"|"0.2": CI([0, 1])}}`."""
    outer = expect_object(value, path)
    result: dict[str, dict[str, dict[str, float | None]]] = {}
    for norm in NORMALIZERS:
        norm_path = f"{path}.{norm}"
        inner = expect_object(require_key(outer, norm, norm_path), norm_path)
        result[norm] = {
            key: expect_ci(
                require_key(inner, key, f"{norm_path}.{key}"),
                f"{norm_path}.{key}",
                min_value=0.0,
                max_value=1.0,
            )
            for key in PCK_THRESHOLD_KEYS
        }
    return result


def parse_pck_per_joint(value: object, path: str) -> dict[str, dict[str, dict[str, float | None]]]:
    """Kiểm khối `pck_per_joint`: `{torso|bbox: {"0.2": {<SW12>: tỉ lệ | null}}}`."""
    outer = expect_object(value, path)
    result: dict[str, dict[str, dict[str, float | None]]] = {}
    for norm in NORMALIZERS:
        norm_path = f"{path}.{norm}"
        inner = expect_object(require_key(outer, norm, norm_path), norm_path)
        thresh_path = f"{norm_path}.{PCK_PER_JOINT_KEY}"
        result[norm] = {
            PCK_PER_JOINT_KEY: expect_named_values(
                require_key(inner, PCK_PER_JOINT_KEY, thresh_path),
                thresh_path,
                SW12,
                UNIT_BOUNDS,
            )
        }
    return result


def parse_nme(value: object, path: str) -> dict[str, dict[str, float | None]]:
    """Kiểm khối `nme`: `{torso|bbox: CI(>= 0)}`."""
    outer = expect_object(value, path)
    return {
        norm: expect_ci(
            require_key(outer, norm, f"{path}.{norm}"),
            f"{path}.{norm}",
            min_value=0.0,
        )
        for norm in NORMALIZERS
    }


def parse_nme_per_joint(value: object, path: str) -> dict[str, dict[str, float | None]]:
    """Kiểm khối `nme_per_joint`: `{"torso": {<SW12>: số >= 0 | null}}`."""
    outer = expect_object(value, path)
    torso_path = f"{path}.torso"
    return {
        "torso": expect_named_values(
            require_key(outer, "torso", torso_path),
            torso_path,
            SW12,
            NONNEG_BOUNDS,
        )
    }


def _parse_stratum(item: object, path: str) -> dict[str, Any]:
    obj = expect_object(item, path)
    return {
        "action": expect_str(
            require_key(obj, "action", f"{path}.action"),
            f"{path}.action",
            allow_empty=True,
        ),
        "view": expect_nullable_str(require_key(obj, "view", f"{path}.view"), f"{path}.view"),
        "n_videos": expect_int(
            require_key(obj, "n_videos", f"{path}.n_videos"),
            f"{path}.n_videos",
            min_value=0,
        ),
        "pck_torso_02": expect_nullable_number(
            require_key(obj, "pck_torso_02", f"{path}.pck_torso_02"),
            f"{path}.pck_torso_02",
            min_value=0.0,
            max_value=1.0,
        ),
        "insufficient": expect_bool(
            require_key(obj, "insufficient", f"{path}.insufficient"),
            f"{path}.insufficient",
        ),
    }


def parse_strata(value: object, path: str) -> list[dict[str, Any]]:
    """Kiểm mảng phân tầng `strata[]` của hợp đồng C7."""
    items = expect_list(value, path)
    return [_parse_stratum(item, f"{path}[{idx}]") for idx, item in enumerate(items)]


def _parse_fit(value: object, path: str) -> dict[str, float | None]:
    obj = expect_object(value, path)
    return {
        "slope": expect_nullable_number(
            require_key(obj, "slope", f"{path}.slope"), f"{path}.slope"
        ),
        "intercept": expect_nullable_number(
            require_key(obj, "intercept", f"{path}.intercept"), f"{path}.intercept"
        ),
        "r2": expect_nullable_number(require_key(obj, "r2", f"{path}.r2"), f"{path}.r2"),
        "resid_sd": expect_nullable_number(
            require_key(obj, "resid_sd", f"{path}.resid_sd"),
            f"{path}.resid_sd",
            min_value=0.0,
        ),
    }


def _parse_exercises(value: object, path: str) -> list[str]:
    items = expect_list(value, path)
    return [expect_str(item, f"{path}[{idx}]") for idx, item in enumerate(items)]


def _parse_angle(item: object, path: str) -> dict[str, Any]:
    obj = expect_object(item, path)
    return {
        "measurement": expect_str(
            require_key(obj, "measurement", f"{path}.measurement"), f"{path}.measurement"
        ),
        "exercises": _parse_exercises(
            require_key(obj, "exercises", f"{path}.exercises"), f"{path}.exercises"
        ),
        "view": expect_nullable_str(require_key(obj, "view", f"{path}.view"), f"{path}.view"),
        "n": expect_int(require_key(obj, "n", f"{path}.n"), f"{path}.n", min_value=0),
        "mae": expect_nullable_number(
            require_key(obj, "mae", f"{path}.mae"), f"{path}.mae", min_value=0.0
        ),
        "rmse": expect_nullable_number(
            require_key(obj, "rmse", f"{path}.rmse"), f"{path}.rmse", min_value=0.0
        ),
        "bias": expect_nullable_number(require_key(obj, "bias", f"{path}.bias"), f"{path}.bias"),
        "sd": expect_nullable_number(
            require_key(obj, "sd", f"{path}.sd"), f"{path}.sd", min_value=0.0
        ),
        "loa": expect_nullable_pair(require_key(obj, "loa", f"{path}.loa"), f"{path}.loa"),
        "mae_ci95": expect_nullable_pair(
            require_key(obj, "mae_ci95", f"{path}.mae_ci95"), f"{path}.mae_ci95"
        ),
        "coverage": expect_nullable_number(
            require_key(obj, "coverage", f"{path}.coverage"),
            f"{path}.coverage",
            min_value=0.0,
            max_value=1.0,
        ),
        "fit": _parse_fit(require_key(obj, "fit", f"{path}.fit"), f"{path}.fit"),
        "insufficient": expect_bool(
            require_key(obj, "insufficient", f"{path}.insufficient"), f"{path}.insufficient"
        ),
    }


def parse_angles(value: object, path: str) -> list[dict[str, Any]]:
    """Kiểm mảng đồng thuận góc `angles[]` của hợp đồng C7."""
    items = expect_list(value, path)
    return [_parse_angle(item, f"{path}[{idx}]") for idx, item in enumerate(items)]


def parse_latency(value: object, path: str) -> dict[str, float | int | None]:
    """Kiểm khối `latency_ms` của hợp đồng C7."""
    obj = expect_object(value, path)
    return {
        "p50": expect_nullable_number(
            require_key(obj, "p50", f"{path}.p50"), f"{path}.p50", min_value=0.0
        ),
        "p95": expect_nullable_number(
            require_key(obj, "p95", f"{path}.p95"), f"{path}.p95", min_value=0.0
        ),
        "mean": expect_nullable_number(
            require_key(obj, "mean", f"{path}.mean"), f"{path}.mean", min_value=0.0
        ),
        "n": expect_int(require_key(obj, "n", f"{path}.n"), f"{path}.n", min_value=0),
        "warmup_excluded": expect_int(
            require_key(obj, "warmup_excluded", f"{path}.warmup_excluded"),
            f"{path}.warmup_excluded",
            min_value=0,
        ),
    }
