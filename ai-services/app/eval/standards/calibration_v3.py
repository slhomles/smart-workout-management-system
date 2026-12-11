"""Hiệu chỉnh ngưỡng E6: điều phối ROM Penn train, ROC EC3D train và ánh xạ C7 (spec §2.6)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from app.eval.pose_accuracy import angles
from app.eval.pose_data.errors import EvalConfigError
from app.eval.pose_data.records import GtRecord
from app.eval.standards.calibration_roc import (
    ROC_TASK_BY_KEY,
    UNCOVERED_EC3D_LABELS,
    compute_all_roc,
    round4,
)
from app.eval.standards.calibration_rom import PENN_DATASET, compute_rom_by_slug
from app.eval.standards.ec3d import Sequence3D
from app.eval.standards.proposals import PROPOSALS_SCHEMA, parse_proposals
from app.eval.standards.provenance_model import ItemSpec, expected_items, rules_sha256
from app.video_worker.geometry import round_half_up
from app.video_worker.rules import ExerciseRule, PoseRules
from app.video_worker.rules_schema import MAX_MARGIN_DEGREE

CLEAN_CONDITION = "clean"
NOTE_ROM_INSUFFICIENT = "rom: insufficient"
NOTE_ROC_INSUFFICIENT = "roc: insufficient"
NOTE_UNMAPPED = "unmapped"
NOTE_APPROX_PLANK_PIKE = "gần đúng: hunch_back ↔ PLANK_HIP_PIKE"
NOTE_LUNGE_REP_ONLY = "walking-lunge chỉ hiệu chỉnh ngưỡng rep"


@dataclass(frozen=True)
class CalibrationInputs:
    """Đầu vào gom gọn cho `build_proposals` (không thay đổi file luật hay provenance)."""

    rules: PoseRules
    rules_bytes: bytes
    penn_records: Sequence[GtRecord]
    ec3d_sequences: Sequence[Sequence3D]
    metrics: Mapping[str, Any]
    run_id: str


@dataclass(frozen=True)
class _C7Match:
    slope: float | None
    intercept: float | None
    mae: float | None
    loa: tuple[float, float] | None
    dataset: str


@dataclass(frozen=True)
class _FieldTarget:
    slug: str
    item_key: str
    field: str
    spec: ItemSpec


@dataclass(frozen=True)
class _BuildContext:
    rules: PoseRules
    rom_by_slug: Mapping[str, dict[str, Any]]
    rom_insufficient: frozenset[str]
    roc_by_key: Mapping[tuple[str, str, str], dict[str, Any] | None]
    angles_list: Sequence[Mapping[str, Any]]
    metrics_dataset: str


def _validate_inputs(inputs: CalibrationInputs) -> tuple[Sequence[Mapping[str, Any]], str, str]:
    if inputs.metrics.get("condition") != CLEAN_CONDITION:
        raise EvalConfigError(
            f"hiệu chỉnh E6 chỉ dùng kết quả C7 ở điều kiện {CLEAN_CONDITION!r}, "
            f"nhận {inputs.metrics.get('condition')!r}"
        )
    if not isinstance(inputs.run_id, str) or not inputs.run_id.strip():
        raise EvalConfigError("run_id không được rỗng")
    model_id = inputs.metrics.get("model_id")
    if not isinstance(model_id, str) or not model_id.strip():
        raise EvalConfigError("metrics thiếu model_id hợp lệ")
    raw_angles = inputs.metrics.get("angles")
    if not isinstance(raw_angles, Sequence):
        raise EvalConfigError("metrics thiếu danh sách angles")
    raw_dataset = inputs.metrics.get("dataset")
    dataset = raw_dataset if isinstance(raw_dataset, str) and raw_dataset.strip() else PENN_DATASET
    return raw_angles, model_id, dataset


def _select_c7_entry(
    angles_list: Sequence[Mapping[str, Any]], measurement: str, slug: str, view: str
) -> Mapping[str, Any] | None:
    matches = [
        entry
        for entry in angles_list
        if entry.get("measurement") == measurement and slug in entry.get("exercises", ())
    ]
    if not matches:
        return None
    return next((entry for entry in matches if entry.get("view") == view), matches[0])


def _parse_loa_pair(raw_loa: object) -> tuple[float, float] | None:
    if isinstance(raw_loa, Sequence) and not isinstance(raw_loa, str) and len(raw_loa) == 2:
        return (round4(float(raw_loa[0])), round4(float(raw_loa[1])))
    return None


def _opt_float(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return float(value)


def _extract_c7_match(entry: Mapping[str, Any] | None, dataset: str) -> _C7Match:
    if entry is None or bool(entry.get("insufficient")):
        return _C7Match(None, None, None, None, dataset)
    fit = entry.get("fit")
    fit_map = fit if isinstance(fit, Mapping) else {}
    return _C7Match(
        slope=_opt_float(fit_map.get("slope")),
        intercept=_opt_float(fit_map.get("intercept")),
        mae=_opt_float(entry.get("mae")),
        loa=_parse_loa_pair(entry.get("loa")),
        dataset=dataset,
    )


def _current_field_value(rule: ExerciseRule, item_key: str, field: str) -> float | None:
    if item_key == "rep" and rule.rep is not None:
        raw = getattr(rule.rep, field, None)
        return None if raw is None else round4(float(raw))
    for check in rule.checks:
        if check.mistake_code == item_key:
            raw = getattr(check, field, None)
            return None if raw is None else round4(float(raw))
    if rule.rep is not None and rule.rep.partial_mistake_code == item_key:
        raw = getattr(rule.rep, field, None)
        return None if raw is None else round4(float(raw))
    return None


def _clamp_margin(mae: float | None) -> float | None:
    return None if mae is None else max(0.0, min(float(MAX_MARGIN_DEGREE), round_half_up(mae)))


def _resolve_evidence_level(
    roc_data: Mapping[str, Any] | None, rom_data: Mapping[str, Any] | None, c7: _C7Match
) -> str:
    if roc_data is not None and (int(roc_data["n_pos"]) + int(roc_data["n_neg"])) > 0:
        return "A"
    if rom_data is not None or c7.mae is not None:
        return "B"
    return "C"


def _resolve_true_and_notes(
    target: _FieldTarget,
    ctx: _BuildContext,
    rom_data: Mapping[str, Any] | None,
    roc_data: Mapping[str, Any] | None,
) -> tuple[float | None, list[str]]:
    notes: list[str] = []
    if target.item_key == "rep" and target.slug in ctx.rom_insufficient:
        notes.append(NOTE_ROM_INSUFFICIENT)
    roc_task = ROC_TASK_BY_KEY.get((target.slug, target.item_key, target.field))
    if roc_task is not None and roc_data is None:
        notes.append(NOTE_ROC_INSUFFICIENT)
    if roc_task is not None and roc_task.approximate:
        notes.append(NOTE_APPROX_PLANK_PIKE)
    if target.slug == "walking-lunge":
        notes.append(NOTE_LUNGE_REP_ONLY)
    true_value = rom_data["suggested"].get(target.field) if rom_data is not None else None
    if roc_data is not None:
        true_value = roc_data["youden"]["threshold"]
    return true_value, notes


def _map_true_value(true_value: float | None, c7: _C7Match, notes: list[str]) -> float | None:
    if c7.slope is None or c7.intercept is None:
        notes.append(NOTE_UNMAPPED)
        return None
    return None if true_value is None else round_half_up(c7.slope * true_value + c7.intercept)


def _measurement_error_dict(c7: _C7Match) -> dict[str, Any] | None:
    if c7.mae is None or c7.loa is None:
        return None
    return {"mae_deg": round4(c7.mae), "loa_deg": list(c7.loa), "dataset": c7.dataset}


def _build_field_item(target: _FieldTarget, ctx: _BuildContext) -> dict[str, Any]:
    rule = ctx.rules.exercises[target.slug]
    rom_data = ctx.rom_by_slug.get(target.slug) if target.item_key == "rep" else None
    roc_data = ctx.roc_by_key.get((target.slug, target.item_key, target.field))
    true_value, notes = _resolve_true_and_notes(target, ctx, rom_data, roc_data)
    c7_entry = _select_c7_entry(ctx.angles_list, target.spec.measurement, target.slug, rule.view)
    c7 = _extract_c7_match(c7_entry, ctx.metrics_dataset)
    mapped = _map_true_value(true_value, c7, notes)
    return {
        "exercise_slug": target.slug,
        "item_key": target.item_key,
        "measurement": target.spec.measurement,
        "field": target.field,
        "current_value": _current_field_value(rule, target.item_key, target.field),
        "rom": rom_data,
        "roc": roc_data,
        "true_value_suggested": None if true_value is None else round4(true_value),
        "mapped_measured": mapped,
        "margin_deg_suggested": _clamp_margin(c7.mae),
        "measurement_error": _measurement_error_dict(c7),
        "evidence_level_suggested": _resolve_evidence_level(roc_data, rom_data, c7),
        "notes": notes,
    }


def build_proposals(inputs: CalibrationInputs) -> dict[str, Any]:
    """Chạy E6 (ROM Penn train + ROC EC3D train + ánh xạ C7) và trả `sw-proposals/v1` đã kiểm hợp lệ."""
    angles_list, model_id, metrics_dataset = _validate_inputs(inputs)
    catalog = angles.catalog_from_rules(inputs.rules)
    rom_by_slug, rom_insufficient = compute_rom_by_slug(inputs.penn_records, inputs.rules, catalog)
    roc_by_key = compute_all_roc(inputs.rules, catalog, inputs.ec3d_sequences)
    ctx = _BuildContext(
        rules=inputs.rules,
        rom_by_slug=rom_by_slug,
        rom_insufficient=rom_insufficient,
        roc_by_key=roc_by_key,
        angles_list=angles_list,
        metrics_dataset=metrics_dataset,
    )
    items = [
        _build_field_item(_FieldTarget(slug, item_key, field, spec), ctx)
        for slug in sorted(inputs.rules.exercises)
        for item_key, spec in expected_items(inputs.rules.exercises[slug]).items()
        for field in spec.threshold_fields
    ]
    payload: dict[str, Any] = {
        "schema": PROPOSALS_SCHEMA,
        "rules_sha256": rules_sha256(inputs.rules_bytes),
        "metrics_model_id": model_id,
        "run_id": inputs.run_id,
        "items": items,
        "uncovered": [{"act": act, "label": label} for act, label in sorted(UNCOVERED_EC3D_LABELS)],
    }
    return parse_proposals(payload)
