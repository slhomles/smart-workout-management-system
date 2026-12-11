"""Validator và kiểm độ phủ cho file nguồn gốc ngưỡng C6 `pose-rules-provenance.json` (spec §2.3)."""

from collections.abc import Mapping

from app.eval.pose_accuracy.contract_checks import expect_nullable_number, expect_nullable_str
from app.eval.pose_data.checks import (
    expect_enum,
    expect_finite_number,
    expect_int,
    expect_list,
    expect_number_in_range,
    expect_object,
    expect_optional_finite_number,
    expect_optional_int,
    expect_str,
    require_key,
)
from app.eval.pose_data.errors import fail
from app.eval.standards.provenance_model import (
    CALIBRATION_METHODS,
    EVIDENCE_LEVELS,
    ITEM_STATUSES,
    PROVENANCE_VERSION,
    SHA256_HEX_PATTERN,
    Calibration,
    ExerciseProvenance,
    ItemSpec,
    LiteratureCite,
    MeasurementError,
    Provenance,
    ProvenanceItem,
    Reference,
    check_coverage,
    compute_evidence_level,
    expected_items,
    is_valid_iso_date,
    rules_sha256,
)
from app.video_worker.rules import VIEWS, ExerciseRule, PoseRules, load_pose_rules
from app.video_worker.rules_schema import MAX_MARGIN_DEGREE, PHASES

__all__ = [
    "CALIBRATION_METHODS",
    "EVIDENCE_LEVELS",
    "ITEM_STATUSES",
    "PROVENANCE_VERSION",
    "Calibration",
    "ExerciseProvenance",
    "ItemSpec",
    "LiteratureCite",
    "MeasurementError",
    "Provenance",
    "ProvenanceItem",
    "Reference",
    "check_coverage",
    "compute_evidence_level",
    "expected_items",
    "parse_provenance",
    "rules_sha256",
]


def _field(raw: dict[str, object], key: str, prefix: str) -> tuple[object, str]:
    path = f"{prefix}.{key}"
    return require_key(raw, key, path), path


def _req_str(raw: dict[str, object], key: str, prefix: str) -> str:
    value, path = _field(raw, key, prefix)
    return expect_str(value, path)


def _req_nullable_str(raw: dict[str, object], key: str, prefix: str) -> str | None:
    value, path = _field(raw, key, prefix)
    return expect_nullable_str(value, path)


def _req_enum(raw: dict[str, object], key: str, options: tuple[str, ...], prefix: str) -> str:
    value, path = _field(raw, key, prefix)
    return expect_enum(value, options, path)


def _expect_iso_date(value: object, path: str) -> str:
    if not isinstance(value, str) or not is_valid_iso_date(value):
        fail(path, "phải là ngày ISO hợp lệ dạng YYYY-MM-DD")
    return value


def _expect_sha256(value: object, path: str) -> str:
    if not isinstance(value, str) or SHA256_HEX_PATTERN.fullmatch(value) is None:
        fail(path, "phải là chuỗi SHA-256 hex chữ thường gồm 64 ký tự")
    return value


def _expect_ordered_pair(
    value: object, path: str, *, unit_interval: bool = False
) -> tuple[float, float]:
    raw = expect_list(value, path, length=2)
    if unit_interval:
        lo = expect_number_in_range(raw[0], f"{path}.0", min_value=0.0, max_value=1.0)
        hi = expect_number_in_range(raw[1], f"{path}.1", min_value=0.0, max_value=1.0)
    else:
        lo = expect_finite_number(raw[0], f"{path}.0")
        hi = expect_finite_number(raw[1], f"{path}.1")
    if lo > hi:
        fail(path, "giá trị đầu phải nhỏ hơn hoặc bằng giá trị sau")
    return lo, hi


def _parse_reference(ref_id: str, value: object) -> Reference:
    path = f"references.{ref_id}"
    if not isinstance(ref_id, str) or not ref_id.strip():
        fail(path, "ref_id không được rỗng")
    raw = expect_object(value, path)
    year_val, year_path = _field(raw, "year", path)
    acc_val, acc_path = _field(raw, "accessed", path)
    return Reference(
        title=_req_str(raw, "title", path),
        authors=_req_nullable_str(raw, "authors", path),
        year=expect_optional_int(year_val, year_path, min_value=1),
        venue=_req_nullable_str(raw, "venue", path),
        url=_req_nullable_str(raw, "url", path),
        doi=_req_nullable_str(raw, "doi", path),
        accessed=_expect_iso_date(acc_val, acc_path),
    )


def _parse_phases(value: object, path: str) -> tuple[str, ...]:
    raw = expect_list(value, path)
    if not raw:
        fail(path, "phải là mảng pha không rỗng")
    return tuple(expect_enum(entry, PHASES, f"{path}.{idx}") for idx, entry in enumerate(raw))


def _parse_threshold_fields(value: object, path: str) -> tuple[str, ...]:
    raw = expect_list(value, path)
    return tuple(expect_str(entry, f"{path}.{idx}") for idx, entry in enumerate(raw))


def _parse_literature(
    value: object, references: Mapping[str, Reference], path: str
) -> tuple[LiteratureCite, ...]:
    raw_list = expect_list(value, path)
    if not raw_list:
        fail(path, "phải có ít nhất 1 mục tài liệu tham khảo")
    cites: list[LiteratureCite] = []
    for index, entry in enumerate(raw_list):
        cite_path = f"{path}.{index}"
        obj = expect_object(entry, cite_path)
        ref_id = _req_str(obj, "ref_id", cite_path)
        if ref_id not in references:
            fail(f"{cite_path}.ref_id", f"ref_id không có trong references: {ref_id!r}")
        cites.append(
            LiteratureCite(
                ref_id=ref_id,
                claim=_req_str(obj, "claim", cite_path),
                locator=_req_str(obj, "locator", cite_path),
            )
        )
    return tuple(cites)


def _parse_calibration(value: object, path: str) -> Calibration | None:
    if value is None:
        return None
    raw = expect_object(value, path)
    ci_val, ci_path = _field(raw, "auc_ci95", path)
    ci = None if ci_val is None else _expect_ordered_pair(ci_val, ci_path, unit_interval=True)
    nv_val, nv_path = _field(raw, "n_videos", path)
    ns_val, ns_path = _field(raw, "n_samples", path)
    auc_val, auc_path = _field(raw, "auc", path)
    tt_val, tt_path = _field(raw, "threshold_true_deg", path)
    tm_val, tm_path = _field(raw, "threshold_measured_deg", path)
    return Calibration(
        dataset=_req_str(raw, "dataset", path),
        split=_req_str(raw, "split", path),
        n_videos=expect_int(nv_val, nv_path, min_value=0),
        n_samples=expect_int(ns_val, ns_path, min_value=0),
        method=_req_enum(raw, "method", CALIBRATION_METHODS, path),
        auc=expect_nullable_number(auc_val, auc_path, min_value=0.0, max_value=1.0),
        auc_ci95=ci,
        threshold_true_deg=expect_optional_finite_number(tt_val, tt_path),
        threshold_measured_deg=expect_optional_finite_number(tm_val, tm_path),
        run_id=_req_str(raw, "run_id", path),
    )


def _parse_measurement_error(value: object, path: str) -> MeasurementError | None:
    if value is None:
        return None
    raw = expect_object(value, path)
    mae_val, mae_path = _field(raw, "mae_deg", path)
    mae = expect_finite_number(mae_val, mae_path)
    if mae < 0.0:
        fail(mae_path, "phải lớn hơn hoặc bằng 0")
    loa_val, loa_path = _field(raw, "loa_deg", path)
    return MeasurementError(
        model_id=_req_str(raw, "model_id", path),
        dataset=_req_str(raw, "dataset", path),
        mae_deg=mae,
        loa_deg=_expect_ordered_pair(loa_val, loa_path),
        run_id=_req_str(raw, "run_id", path),
    )


def _parse_item(
    value: object, references: Mapping[str, Reference], path: str
) -> ProvenanceItem:
    raw = expect_object(value, path)
    phases = _parse_phases(*_field(raw, "phases", path))
    fields = _parse_threshold_fields(*_field(raw, "threshold_fields", path))
    lit_val, lit_path = _field(raw, "literature", path)
    literature = _parse_literature(lit_val, references, lit_path)
    calibration = _parse_calibration(*_field(raw, "calibration", path))
    error = _parse_measurement_error(*_field(raw, "measurement_error", path))
    margin_val, margin_path = _field(raw, "margin_deg_suggested", path)
    margin = expect_nullable_number(
        margin_val, margin_path, min_value=0.0, max_value=float(MAX_MARGIN_DEGREE)
    )
    status = _req_enum(raw, "status", ITEM_STATUSES, path)
    level = _req_enum(raw, "evidence_level", EVIDENCE_LEVELS, path)
    item = ProvenanceItem(
        _req_str(raw, "measurement", path),
        _req_str(raw, "angle_definition", path),
        phases,
        fields,
        literature,
        level,
        calibration,
        error,
        margin,
        status,
    )
    expected_level = compute_evidence_level(item)
    if level != expected_level:
        fail(
            f"{path}.evidence_level",
            f"mức bằng chứng {level!r} không khớp dữ liệu (kỳ vọng {expected_level!r})",
        )
    return item


def _allowed_item_keys(rule: ExerciseRule) -> set[str]:
    keys = {"rep", "hold"}
    keys.update(check.mistake_code for check in rule.checks)
    if rule.rep is not None and rule.rep.partial_mistake_code is not None:
        keys.add(rule.rep.partial_mistake_code)
    return keys


def _parse_exercise(
    slug: str, value: object, rules: PoseRules, references: Mapping[str, Reference]
) -> ExerciseProvenance:
    ex_path = f"exercises.{slug}"
    if slug not in rules.exercises:
        fail(ex_path, f"slug bài tập không có trong pose-rules.json: {slug!r}")
    raw = expect_object(value, ex_path)
    view = _req_enum(raw, "view", VIEWS, ex_path)
    raw_items = expect_object(*_field(raw, "items", ex_path))
    allowed = _allowed_item_keys(rules.exercises[slug])
    parsed_items: dict[str, ProvenanceItem] = {}
    for key, raw_item in raw_items.items():
        item_path = f"{ex_path}.items.{key}"
        if key not in allowed:
            fail(item_path, f"mã item không có trong luật của bài {slug!r}: {key!r}")
        parsed_items[key] = _parse_item(raw_item, references, item_path)
    return ExerciseProvenance(view=view, items=parsed_items)


def parse_provenance(obj: object, rules: PoseRules | None = None) -> Provenance:
    """Kiểm và chuyển object JSON C6 sang `Provenance`; sai contract thì ném `EvalContractError`."""
    root = expect_object(obj, "")
    version = expect_int(require_key(root, "version", "version"), "version")
    if version != PROVENANCE_VERSION:
        fail("version", f"phải bằng {PROVENANCE_VERSION}")
    sha = _expect_sha256(require_key(root, "rules_sha256", "rules_sha256"), "rules_sha256")
    raw_refs = expect_object(require_key(root, "references", "references"), "references")
    references = {ref_id: _parse_reference(ref_id, val) for ref_id, val in raw_refs.items()}
    active_rules = load_pose_rules() if rules is None else rules
    raw_exercises = expect_object(require_key(root, "exercises", "exercises"), "exercises")
    exercises = {
        slug: _parse_exercise(slug, val, active_rules, references)
        for slug, val in raw_exercises.items()
    }
    return Provenance(version=version, rules_sha256=sha, references=references, exercises=exercises)
