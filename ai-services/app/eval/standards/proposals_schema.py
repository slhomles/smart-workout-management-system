"""Validator hợp đồng `sw-proposals/v1` cho bảng đề xuất hiệu chỉnh ngưỡng E6 (spec §2.6)."""

from __future__ import annotations

from typing import Any

from app.eval.pose_accuracy.contract_checks import (
    expect_bool,
    expect_exact_str,
    expect_nullable_number,
)
from app.eval.pose_data.checks import (
    expect_enum,
    expect_finite_number,
    expect_int,
    expect_list,
    expect_number_in_range,
    expect_object,
    expect_str,
    require_key,
)
from app.eval.pose_data.errors import fail
from app.eval.standards.provenance_model import EVIDENCE_LEVELS, SHA256_HEX_PATTERN
from app.eval.standards.roc import VALID_DIRECTIONS
from app.video_worker.rules_schema import MAX_MARGIN_DEGREE

PROPOSALS_SCHEMA = "sw-proposals/v1"


def _field(raw: dict[str, object], key: str, prefix: str) -> tuple[object, str]:
    path = f"{prefix}.{key}" if prefix else key
    return require_key(raw, key, path), path


def _expect_sha256(value: object, path: str) -> str:
    if not isinstance(value, str) or SHA256_HEX_PATTERN.fullmatch(value) is None:
        fail(path, "phải là chuỗi SHA-256 hex chữ thường gồm 64 ký tự")
    return value


def _expect_ordered_pair(value: object, path: str, *, unit_interval: bool = False) -> list[float]:
    items = expect_list(value, path, length=2)
    if unit_interval:
        lo = expect_number_in_range(items[0], f"{path}[0]", min_value=0.0, max_value=1.0)
        hi = expect_number_in_range(items[1], f"{path}[1]", min_value=0.0, max_value=1.0)
    else:
        lo = expect_finite_number(items[0], f"{path}[0]")
        hi = expect_finite_number(items[1], f"{path}[1]")
    if lo > hi:
        fail(path, "giá trị đầu phải nhỏ hơn hoặc bằng giá trị sau")
    return [lo, hi]


def _parse_rom(value: object, path: str) -> dict[str, Any] | None:
    if value is None:
        return None
    raw = expect_object(value, path)
    sug_val, sug_path = _field(raw, "suggested", path)
    sug_obj = expect_object(sug_val, sug_path)
    return {
        "dataset": expect_str(*_field(raw, "dataset", path)),
        "split": expect_str(*_field(raw, "split", path)),
        "n_videos": expect_int(*_field(raw, "n_videos", path), min_value=0),
        "n_samples": expect_int(*_field(raw, "n_samples", path), min_value=0),
        "p10": expect_finite_number(*_field(raw, "p10", path)),
        "p50": expect_finite_number(*_field(raw, "p50", path)),
        "p90": expect_finite_number(*_field(raw, "p90", path)),
        "suggested": {
            "extended_deg": expect_finite_number(*_field(sug_obj, "extended_deg", sug_path)),
            "flexed_deg": expect_finite_number(*_field(sug_obj, "flexed_deg", sug_path)),
            "partial_deg": expect_finite_number(*_field(sug_obj, "partial_deg", sug_path)),
        },
    }


def _parse_roc_point(value: object, path: str) -> dict[str, float]:
    raw = expect_object(value, path)
    return {
        "threshold": expect_finite_number(*_field(raw, "threshold", path)),
        "tpr": expect_number_in_range(*_field(raw, "tpr", path), min_value=0.0, max_value=1.0),
        "fpr": expect_number_in_range(*_field(raw, "fpr", path), min_value=0.0, max_value=1.0),
        "precision": expect_number_in_range(*_field(raw, "precision", path), min_value=0.0, max_value=1.0),
        "recall": expect_number_in_range(*_field(raw, "recall", path), min_value=0.0, max_value=1.0),
        "f1": expect_number_in_range(*_field(raw, "f1", path), min_value=0.0, max_value=1.0),
    }


def _parse_roc(value: object, path: str) -> dict[str, Any] | None:
    if value is None:
        return None
    raw = expect_object(value, path)
    sub_val, sub_path = _field(raw, "subjects", path)
    subjects = [expect_str(item, f"{sub_path}[{idx}]") for idx, item in enumerate(expect_list(sub_val, sub_path))]
    ci_val, ci_path = _field(raw, "auc_ci95", path)
    auc_ci = None if ci_val is None else _expect_ordered_pair(ci_val, ci_path, unit_interval=True)
    dir_val, dir_path = _field(raw, "direction", path)
    return {
        "dataset": expect_str(*_field(raw, "dataset", path)),
        "split": expect_str(*_field(raw, "split", path)),
        "act": expect_str(*_field(raw, "act", path)),
        "positive_label": expect_str(*_field(raw, "positive_label", path)),
        "feature": expect_str(*_field(raw, "feature", path)),
        "direction": expect_enum(dir_val, VALID_DIRECTIONS, dir_path),
        "approximate": expect_bool(*_field(raw, "approximate", path)),
        "subjects": subjects,
        "n_pos": expect_int(*_field(raw, "n_pos", path), min_value=0),
        "n_neg": expect_int(*_field(raw, "n_neg", path), min_value=0),
        "auc": expect_number_in_range(*_field(raw, "auc", path), min_value=0.0, max_value=1.0),
        "auc_ci95": auc_ci,
        "youden": _parse_roc_point(*_field(raw, "youden", path)),
        "f1": _parse_roc_point(*_field(raw, "f1", path)),
    }


def _parse_item_measurement_error(value: object, path: str) -> dict[str, Any] | None:
    if value is None:
        return None
    raw = expect_object(value, path)
    mae_val, mae_path = _field(raw, "mae_deg", path)
    mae = expect_finite_number(mae_val, mae_path)
    if mae < 0.0:
        fail(mae_path, "phải lớn hơn hoặc bằng 0")
    return {
        "mae_deg": mae,
        "loa_deg": _expect_ordered_pair(*_field(raw, "loa_deg", path)),
        "dataset": expect_str(*_field(raw, "dataset", path)),
    }


def _parse_item(value: object, path: str) -> dict[str, Any]:
    raw = expect_object(value, path)
    notes_val, notes_path = _field(raw, "notes", path)
    notes = [expect_str(n, f"{notes_path}[{idx}]") for idx, n in enumerate(expect_list(notes_val, notes_path))]
    ev_val, ev_path = _field(raw, "evidence_level_suggested", path)
    return {
        "exercise_slug": expect_str(*_field(raw, "exercise_slug", path)),
        "item_key": expect_str(*_field(raw, "item_key", path)),
        "measurement": expect_str(*_field(raw, "measurement", path)),
        "field": expect_str(*_field(raw, "field", path)),
        "current_value": expect_nullable_number(*_field(raw, "current_value", path)),
        "rom": _parse_rom(*_field(raw, "rom", path)),
        "roc": _parse_roc(*_field(raw, "roc", path)),
        "true_value_suggested": expect_nullable_number(*_field(raw, "true_value_suggested", path)),
        "mapped_measured": expect_nullable_number(*_field(raw, "mapped_measured", path)),
        "margin_deg_suggested": expect_nullable_number(
            *_field(raw, "margin_deg_suggested", path), min_value=0.0, max_value=float(MAX_MARGIN_DEGREE)
        ),
        "measurement_error": _parse_item_measurement_error(*_field(raw, "measurement_error", path)),
        "evidence_level_suggested": expect_enum(ev_val, EVIDENCE_LEVELS, ev_path),
        "notes": notes,
    }


def _parse_uncovered(value: object, path: str) -> list[dict[str, str]]:
    entries = expect_list(value, path)
    parsed: list[dict[str, str]] = []
    for idx, entry in enumerate(entries):
        entry_path = f"{path}[{idx}]"
        obj = expect_object(entry, entry_path)
        parsed.append({
            "act": expect_str(*_field(obj, "act", entry_path)),
            "label": expect_str(*_field(obj, "label", entry_path)),
        })
    return parsed


def parse_proposals(obj: object) -> dict[str, Any]:
    """Kiểm hợp đồng `sw-proposals/v1`; sai kiểu hoặc vi phạm biên thì ném `EvalContractError` đúng `path`."""
    raw = expect_object(obj, "")
    schema_val, schema_path = _field(raw, "schema", "")
    items_raw = expect_list(*_field(raw, "items", ""))
    return {
        "schema": expect_exact_str(schema_val, PROPOSALS_SCHEMA, schema_path),
        "rules_sha256": _expect_sha256(*_field(raw, "rules_sha256", "")),
        "metrics_model_id": expect_str(*_field(raw, "metrics_model_id", "")),
        "run_id": expect_str(*_field(raw, "run_id", "")),
        "items": [_parse_item(item, f"items[{idx}]") for idx, item in enumerate(items_raw)],
        "uncovered": _parse_uncovered(*_field(raw, "uncovered", "")),
    }
