"""Sinh và cập nhật file nguồn gốc ngưỡng C6 `pose-rules-provenance.json` (spec §2.3)."""

import copy
import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import NoReturn

from app.eval.pose_data.errors import EvalConfigError
from app.eval.standards.provenance_model import (
    PROVENANCE_VERSION,
    ItemSpec,
    compute_evidence_level,
    expected_items,
    is_valid_iso_date,
    rules_sha256,
)
from app.video_worker.rules import ExerciseRule, PoseRules

URL_PATTERN = re.compile(r"https?://\S+")
URL_TRAILING_PUNCT = ".,;:)]}>'\""
AUTO_REF_TITLE = "Nguồn ghi trong pose-rules.json"
AUTO_CLAIM = "Nguồn ghi trong field source của luật"


@dataclass(frozen=True)
class ProvenanceInputs:
    """Tham số đầu vào gom gọn cho `init_provenance`."""

    rules: PoseRules
    rules_bytes: bytes
    literature: Mapping[str, object] | None
    existing: Mapping[str, object] | None
    accessed: str


@dataclass(frozen=True)
class _InitSources:
    lit_refs: Mapping[str, object]
    lit_items: Mapping[str, object]
    existing_refs: Mapping[str, object]
    existing_exercises: Mapping[str, object]
    accessed: str


def _reject_constant(name: str) -> NoReturn:
    raise ValueError(f"hằng số {name} không hợp lệ trong JSON")


def load_json_or_none(path: Path) -> dict[str, object] | None:
    """Đọc file JSON object; trả `None` nếu file chưa tồn tại, ném `EvalConfigError` nếu JSON hỏng."""
    if not path.exists():
        return None
    try:
        raw = json.loads(path.read_text(encoding="utf-8"), parse_constant=_reject_constant)
    except (OSError, UnicodeDecodeError, ValueError) as error:
        raise EvalConfigError(f"không đọc được JSON tại {path}: {error}") from error
    if not isinstance(raw, dict):
        raise EvalConfigError(f"gốc JSON tại {path} phải là object")
    return raw


def dump_provenance(obj: Mapping[str, object]) -> str:
    """Chuyển dict provenance sang chuỗi JSON UTF-8 định dạng cố định, kết thúc bằng đúng một `\\n`."""
    return json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def write_provenance(path: Path, obj: Mapping[str, object]) -> None:
    """Ghi file provenance dạng UTF-8 dùng định dạng tất định `dump_provenance`."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(dump_provenance(obj), encoding="utf-8")


def _extract_urls(source: str) -> list[str]:
    seen: set[str] = set()
    urls: list[str] = []
    for match in URL_PATTERN.findall(source):
        cleaned = match.rstrip(URL_TRAILING_PUNCT)
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            urls.append(cleaned)
    return urls


def _default_angle_definition(measurement: str) -> str:
    if measurement.startswith("angle:"):
        parts = measurement.removeprefix("angle:").split("-")
        if len(parts) == 3:
            return f"Góc tại {parts[1]} giữa {parts[0]} và {parts[2]} ({measurement})"
    if measurement.startswith("tilt:"):
        body = measurement.removeprefix("tilt:").split(":")
        if len(body) == 2:
            return f"Độ nghiêng đoạn {body[0]} theo trục {body[1]}"
    if measurement.startswith("xalign:"):
        pair = measurement.removeprefix("xalign:").split("-")
        if len(pair) == 2:
            return f"Lệch ngang giữa {pair[0]} và {pair[1]} so với chiều dài thân"
    return f"Phép đo hình học {measurement}"


def _lookup_nested_mapping(root: Mapping[str, object], *keys: str) -> Mapping[str, object] | None:
    current: object = root
    for key in keys:
        if not isinstance(current, Mapping) or key not in current:
            return None
        current = current[key]
    return current if isinstance(current, Mapping) else None


def _as_mapping(value: object, label: str) -> Mapping[str, object]:
    if value is None:
        return {}
    if not isinstance(value, Mapping):
        raise EvalConfigError(f"{label} phải là object")
    return value


def _parse_sources(inputs: ProvenanceInputs) -> _InitSources:
    if not is_valid_iso_date(inputs.accessed):
        raise EvalConfigError(f"ngày accessed không hợp lệ (cần YYYY-MM-DD): {inputs.accessed!r}")
    lit_root = _as_mapping(inputs.literature, "literature")
    existing_root = _as_mapping(inputs.existing, "existing")
    return _InitSources(
        lit_refs=_as_mapping(lit_root.get("references"), "literature.references"),
        lit_items=_as_mapping(lit_root.get("items"), "literature.items"),
        existing_refs=_as_mapping(existing_root.get("references"), "existing.references"),
        existing_exercises=_as_mapping(existing_root.get("exercises"), "existing.exercises"),
        accessed=inputs.accessed,
    )


def _extract_literature_entry(
    entry: Mapping[str, object], lit_refs: Mapping[str, object], label: str
) -> tuple[str, list[dict[str, object]]]:
    angle_def = entry.get("angle_definition")
    raw_lit = entry.get("literature")
    if not isinstance(angle_def, str) or not angle_def.strip():
        raise EvalConfigError(f"{label}: literature.json thiếu angle_definition hợp lệ")
    if not isinstance(raw_lit, list) or not raw_lit:
        raise EvalConfigError(f"{label}: literature.json thiếu mảng literature không rỗng")
    cites: list[dict[str, object]] = []
    for raw_cite in raw_lit:
        if not isinstance(raw_cite, Mapping):
            raise EvalConfigError(f"{label}: mục literature phải là object")
        ref_id = raw_cite.get("ref_id")
        if not isinstance(ref_id, str) or ref_id not in lit_refs:
            raise EvalConfigError(f"{label}: ref_id {ref_id!r} không có trong literature.references")
        cites.append(copy.deepcopy(dict(raw_cite)))
    return angle_def, cites


def _build_auto_literature(
    slug: str, key: str, rule: ExerciseRule, accessed: str
) -> tuple[list[dict[str, object]], dict[str, dict[str, object]]]:
    urls = _extract_urls(rule.source)
    if not urls:
        raise EvalConfigError(f"{slug}.{key}: field source không có URL nào để dựng nguồn")
    cites: list[dict[str, object]] = []
    refs: dict[str, dict[str, object]] = {}
    for index, url in enumerate(urls, start=1):
        ref_id = f"src-{slug}-{index}"
        refs[ref_id] = {
            "title": AUTO_REF_TITLE,
            "authors": None,
            "year": None,
            "venue": None,
            "url": url,
            "doi": None,
            "accessed": accessed,
        }
        cites.append({"ref_id": ref_id, "claim": AUTO_CLAIM, "locator": url})
    return cites, refs


def _resolve_item_literature(
    slug: str, key: str, rule: ExerciseRule, sources: _InitSources
) -> tuple[str | None, list[dict[str, object]], dict[str, dict[str, object]]]:
    lit_entry = _lookup_nested_mapping(sources.lit_items, slug, key)
    if lit_entry is not None:
        angle_def, cites = _extract_literature_entry(lit_entry, sources.lit_refs, f"{slug}.{key}")
        return angle_def, cites, {}
    existing_item = _lookup_nested_mapping(sources.existing_exercises, slug, "items", key)
    if existing_item is not None:
        old_def = existing_item.get("angle_definition")
        old_lit = existing_item.get("literature")
        if isinstance(old_def, str) and old_def.strip() and isinstance(old_lit, list) and old_lit:
            return old_def, copy.deepcopy(old_lit), {}
    cites, auto_refs = _build_auto_literature(slug, key, rule, sources.accessed)
    return None, cites, auto_refs


def _build_item_dict(
    spec: ItemSpec,
    angle_def: str,
    literature: list[dict[str, object]],
    existing_item: Mapping[str, object] | None,
) -> dict[str, object]:
    calibration = copy.deepcopy(existing_item.get("calibration")) if existing_item else None
    measurement_error = (
        copy.deepcopy(existing_item.get("measurement_error")) if existing_item else None
    )
    margin = copy.deepcopy(existing_item.get("margin_deg_suggested")) if existing_item else None
    raw_status = existing_item.get("status") if existing_item else None
    status = raw_status if isinstance(raw_status, str) else "draft"
    item: dict[str, object] = {
        "measurement": spec.measurement,
        "angle_definition": angle_def,
        "phases": list(spec.phases),
        "threshold_fields": list(spec.threshold_fields),
        "literature": literature,
        "calibration": calibration,
        "measurement_error": measurement_error,
        "margin_deg_suggested": margin,
        "status": status,
    }
    item["evidence_level"] = compute_evidence_level(item)
    return item


def _item_ref_ids(item: Mapping[str, object]) -> list[str]:
    cites = item.get("literature")
    if not isinstance(cites, list):
        return []
    return [
        ref_id
        for cite in cites
        if isinstance(cite, Mapping) and isinstance(ref_id := cite.get("ref_id"), str)
    ]


def _used_ref_ids(exercises: Mapping[str, dict[str, object]]) -> set[str]:
    used: set[str] = set()
    for ex in exercises.values():
        items = ex["items"]
        if not isinstance(items, Mapping):
            continue
        for item in items.values():
            if isinstance(item, Mapping):
                used.update(_item_ref_ids(item))
    return used


def _collect_references(
    exercises: Mapping[str, dict[str, object]],
    sources: _InitSources,
    auto_refs: Mapping[str, dict[str, object]],
) -> dict[str, object]:
    references: dict[str, object] = {}
    for ref_id in sorted(_used_ref_ids(exercises)):
        if ref_id in sources.lit_refs:
            references[ref_id] = copy.deepcopy(sources.lit_refs[ref_id])
        elif ref_id in sources.existing_refs:
            references[ref_id] = copy.deepcopy(sources.existing_refs[ref_id])
        elif ref_id in auto_refs:
            references[ref_id] = copy.deepcopy(auto_refs[ref_id])
        else:
            raise EvalConfigError(f"thiếu định nghĩa tham chiếu cho ref_id: {ref_id!r}")
    return references


def init_provenance(inputs: ProvenanceInputs) -> dict[str, object]:
    """Sinh hoặc cập nhật dict provenance C6 từ luật, `literature.json` và bản cũ (spec §2.3)."""
    sources = _parse_sources(inputs)
    auto_refs: dict[str, dict[str, object]] = {}
    exercises: dict[str, dict[str, object]] = {}
    for slug in sorted(inputs.rules.exercises):
        rule = inputs.rules.exercises[slug]
        specs = expected_items(rule)
        items_out: dict[str, object] = {}
        for key, spec in specs.items():
            angle_def, cites, generated = _resolve_item_literature(slug, key, rule, sources)
            auto_refs.update(generated)
            resolved_def = (
                angle_def if angle_def is not None else _default_angle_definition(spec.measurement)
            )
            existing_item = _lookup_nested_mapping(sources.existing_exercises, slug, "items", key)
            items_out[key] = _build_item_dict(spec, resolved_def, cites, existing_item)
        exercises[slug] = {"view": rule.view, "items": items_out}
    return {
        "version": PROVENANCE_VERSION,
        "rules_sha256": rules_sha256(inputs.rules_bytes),
        "references": _collect_references(exercises, sources, auto_refs),
        "exercises": exercises,
    }
