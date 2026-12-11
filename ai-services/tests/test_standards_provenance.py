"""Kiểm thử C6 nguồn gốc ngưỡng: validator, kiểm độ phủ và sinh/cập nhật provenance (PSTD-02, PSTD-04)."""

import copy
import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from app.eval.pose_data.errors import EvalConfigError, EvalContractError
from app.eval.standards.provenance import (
    check_coverage,
    compute_evidence_level,
    expected_items,
    parse_provenance,
    rules_sha256,
)
from app.eval.standards.provenance_init import (
    ProvenanceInputs,
    dump_provenance,
    init_provenance,
    load_json_or_none,
    write_provenance,
)
from app.video_worker.rules import PoseRules, validate_pose_rules

ACCESSED_DATE = "2026-12-11"


def _squat_rule_dict() -> dict[str, Any]:
    return {
        "source": "Kỹ thuật https://example.com/squat và tài liệu https://example.com/guide.",
        "view": "side",
        "rep": {
            "joint": ["hip", "knee", "ankle"],
            "start": "extended",
            "first_phase": "eccentric",
            "extended_deg": 160,
            "flexed_deg": 90,
            "partial_deg": 130,
            "partial_mistake_code": "DEMO_SHALLOW",
        },
        "checks": [
            {
                "mistake_code": "DEMO_BACK_ROUND",
                "joint": ["shoulder", "hip", "knee"],
                "min_deg": 40,
                "max_deg": None,
                "phases": ["eccentric", "bottom", "concentric"],
                "severity": "critical",
            },
        ],
    }


def _plank_rule_dict() -> dict[str, Any]:
    return {
        "source": "Nguồn https://example.com/plank, chi tiết https://example.com/plank-guide;",
        "mode": "isometric",
        "view": "side",
        "rep": None,
        "hold_joint": ["shoulder", "hip", "ankle"],
        "checks": [
            {
                "type": "segment_tilt",
                "mistake_code": "DEMO_HIP_PIKE",
                "segment": ["shoulder", "hip"],
                "axis": "horizontal",
                "min_deg": None,
                "max_deg": 25,
                "phases": ["hold"],
                "severity": "warning",
            },
        ],
    }


def _sample_rules_dict() -> dict[str, Any]:
    return {
        "version": 1,
        "min_visibility": 0.5,
        "exercises": {
            "demo-squat": _squat_rule_dict(),
            "demo-plank": _plank_rule_dict(),
        },
    }


def _sample_rules_and_bytes() -> tuple[PoseRules, bytes]:
    raw = _sample_rules_dict()
    raw_bytes = (json.dumps(raw, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    return validate_pose_rules(raw), raw_bytes


def _valid_calibration(method: str = "roc_youden", n_samples: int = 20) -> dict[str, Any]:
    return {
        "dataset": "ec3d",
        "split": "train",
        "n_videos": 10,
        "n_samples": n_samples,
        "method": method,
        "auc": 0.85,
        "auc_ci95": [0.75, 0.95],
        "threshold_true_deg": 88.0,
        "threshold_measured_deg": 90.0,
        "run_id": "run-001",
    }


def _valid_measurement_error() -> dict[str, Any]:
    return {
        "model_id": "blazepose-full@0.10.30+5134a3aad27a",
        "dataset": "penn_action",
        "mae_deg": 4.2,
        "loa_deg": [-6.5, 7.1],
        "run_id": "run-e2-001",
    }


def _base_provenance() -> tuple[dict[str, Any], PoseRules, bytes]:
    rules, raw_bytes = _sample_rules_and_bytes()
    inputs = ProvenanceInputs(
        rules=rules,
        rules_bytes=raw_bytes,
        literature=None,
        existing=None,
        accessed=ACCESSED_DATE,
    )
    return init_provenance(inputs), rules, raw_bytes


def _mutate_unknown_slug(doc: dict[str, Any]) -> None:
    doc["exercises"]["ghost-exercise"] = copy.deepcopy(doc["exercises"]["demo-squat"])


def _mutate_unknown_code(doc: dict[str, Any]) -> None:
    items = doc["exercises"]["demo-squat"]["items"]
    items["FAKE_CODE"] = copy.deepcopy(items["rep"])


def _mutate_level_d(doc: dict[str, Any]) -> None:
    doc["exercises"]["demo-squat"]["items"]["rep"]["evidence_level"] = "D"


def _mutate_level_a_no_cal(doc: dict[str, Any]) -> None:
    doc["exercises"]["demo-squat"]["items"]["rep"]["evidence_level"] = "A"


def _mutate_missing_ref(doc: dict[str, Any]) -> None:
    doc["exercises"]["demo-squat"]["items"]["rep"]["literature"][0]["ref_id"] = "missing-ref-id"


def _mutate_bad_accessed(doc: dict[str, Any]) -> None:
    doc["references"]["src-demo-squat-1"]["accessed"] = "11/12/2026"


def _mutate_bad_calendar_date(doc: dict[str, Any]) -> None:
    doc["references"]["src-demo-squat-1"]["accessed"] = "2026-02-30"


def _mutate_auc_over_one(doc: dict[str, Any]) -> None:
    rep = doc["exercises"]["demo-squat"]["items"]["rep"]
    cal = _valid_calibration()
    cal["auc"] = 1.2
    rep["calibration"] = cal
    rep["evidence_level"] = "A"


def _mutate_inverted_ci(doc: dict[str, Any]) -> None:
    rep = doc["exercises"]["demo-squat"]["items"]["rep"]
    cal = _valid_calibration()
    cal["auc_ci95"] = [0.9, 0.7]
    rep["calibration"] = cal
    rep["evidence_level"] = "A"


def _mutate_empty_literature(doc: dict[str, Any]) -> None:
    doc["exercises"]["demo-squat"]["items"]["rep"]["literature"] = []


def _mutate_inverted_loa(doc: dict[str, Any]) -> None:
    rep = doc["exercises"]["demo-squat"]["items"]["rep"]
    err = _valid_measurement_error()
    err["loa_deg"] = [5.0, -1.0]
    rep["measurement_error"] = err
    rep["evidence_level"] = "B"


def _mutate_bool_margin(doc: dict[str, Any]) -> None:
    doc["exercises"]["demo-squat"]["items"]["rep"]["margin_deg_suggested"] = True


INVALID_CASES: list[tuple[str, Callable[[dict[str, Any]], None], str]] = [
    ("unknown_slug", _mutate_unknown_slug, "exercises.ghost-exercise"),
    ("unknown_code", _mutate_unknown_code, "exercises.demo-squat.items.FAKE_CODE"),
    ("level_d", _mutate_level_d, "exercises.demo-squat.items.rep.evidence_level"),
    ("level_a_no_cal", _mutate_level_a_no_cal, "exercises.demo-squat.items.rep.evidence_level"),
    ("missing_ref", _mutate_missing_ref, "exercises.demo-squat.items.rep.literature.0.ref_id"),
    ("bad_accessed", _mutate_bad_accessed, "references.src-demo-squat-1.accessed"),
    ("bad_calendar_date", _mutate_bad_calendar_date, "references.src-demo-squat-1.accessed"),
    ("auc_over_one", _mutate_auc_over_one, "exercises.demo-squat.items.rep.calibration.auc"),
    ("inverted_ci", _mutate_inverted_ci, "exercises.demo-squat.items.rep.calibration.auc_ci95"),
    ("empty_literature", _mutate_empty_literature, "exercises.demo-squat.items.rep.literature"),
    ("inverted_loa", _mutate_inverted_loa, "exercises.demo-squat.items.rep.measurement_error.loa_deg"),
    ("bool_margin", _mutate_bool_margin, "exercises.demo-squat.items.rep.margin_deg_suggested"),
]


@pytest.mark.tc("PSTD-02")
@pytest.mark.parametrize(("case_name", "mutator", "expected_path"), INVALID_CASES)
def test_parse_provenance_invalid_contract_raises_exact_path(
    case_name: str,
    mutator: Callable[[dict[str, Any]], None],
    expected_path: str,
) -> None:
    """Mỗi đột biến sai contract phải ném EvalContractError với đúng path."""
    doc, rules, _ = _base_provenance()
    mutated = copy.deepcopy(doc)
    mutator(mutated)
    with pytest.raises(EvalContractError) as exc_info:
        parse_provenance(mutated, rules)
    assert exc_info.value.path == expected_path, f"ca {case_name} sai path"


@pytest.mark.tc("PSTD-02")
def test_parse_provenance_valid_and_compute_evidence_levels_pass() -> None:
    """Bản provenance có đủ mức A/B/C parse thành công và compute_evidence_level khớp quy tắc."""
    doc, rules, raw_bytes = _base_provenance()
    items = doc["exercises"]["demo-squat"]["items"]
    items["rep"]["calibration"] = _valid_calibration(method="roc_youden", n_samples=15)
    items["rep"]["evidence_level"] = "A"
    items["DEMO_BACK_ROUND"]["measurement_error"] = _valid_measurement_error()
    items["DEMO_BACK_ROUND"]["evidence_level"] = "B"
    items["DEMO_SHALLOW"]["calibration"] = _valid_calibration(method="rom_percentile", n_samples=0)
    items["DEMO_SHALLOW"]["evidence_level"] = "B"

    parsed = parse_provenance(doc, rules)
    squat_items = parsed.exercises["demo-squat"].items
    assert parsed.rules_sha256 == rules_sha256(raw_bytes)
    assert compute_evidence_level(squat_items["rep"]) == "A"
    assert compute_evidence_level(squat_items["DEMO_BACK_ROUND"]) == "B"
    assert compute_evidence_level(squat_items["DEMO_SHALLOW"]) == "B"
    assert compute_evidence_level(parsed.exercises["demo-plank"].items["hold"]) == "C"


@pytest.mark.tc("PSTD-02")
def test_check_coverage_reports_missing_extra_and_sha_mismatch() -> None:
    """check_coverage trả rỗng khi đủ, báo thiếu item, thừa hold và lệch rules_sha256."""
    doc, rules, raw_bytes = _base_provenance()
    full = parse_provenance(doc, rules)
    assert check_coverage(full, rules, raw_bytes) == []

    missing_doc = copy.deepcopy(doc)
    del missing_doc["exercises"]["demo-squat"]["items"]["DEMO_SHALLOW"]
    missing_issues = check_coverage(parse_provenance(missing_doc, rules), rules, raw_bytes)
    assert any("demo-squat.DEMO_SHALLOW" in msg for msg in missing_issues)

    extra_doc = copy.deepcopy(doc)
    extra_doc["exercises"]["demo-squat"]["items"]["hold"] = copy.deepcopy(
        extra_doc["exercises"]["demo-plank"]["items"]["hold"]
    )
    extra_issues = check_coverage(parse_provenance(extra_doc, rules), rules, raw_bytes)
    assert any("demo-squat.hold" in msg for msg in extra_issues)

    sha_issues = check_coverage(full, rules, raw_bytes + b" ")
    assert any("rules_sha256" in msg for msg in sha_issues)


@pytest.mark.tc("PSTD-02")
def test_expected_items_handles_alignment_and_rejects_knee_valgus() -> None:
    """expected_items tính đúng threshold_fields cho x_alignment và để knee_valgus ném EvalConfigError."""
    raw = _sample_rules_dict()
    raw["exercises"]["demo-squat"]["checks"] = [
        {
            "type": "x_alignment",
            "mistake_code": "DEMO_DRIFT",
            "points": ["wrist", "ankle"],
            "max_ratio": 0.45,
            "phases": ["concentric"],
            "severity": "warning",
        }
    ]
    specs = expected_items(validate_pose_rules(raw).exercises["demo-squat"])
    assert specs["DEMO_DRIFT"].threshold_fields == ("max_ratio",)
    assert specs["rep"].threshold_fields == ("extended_deg", "flexed_deg", "partial_deg")
    assert specs["DEMO_SHALLOW"].threshold_fields == ("partial_deg",)

    raw["exercises"]["demo-squat"]["checks"] = [
        {
            "type": "knee_valgus",
            "mistake_code": "DEMO_VALGUS",
            "min_ratio": 0.8,
            "phases": ["bottom"],
            "severity": "warning",
        }
    ]
    valgus_rules = validate_pose_rules(raw)
    with pytest.raises(EvalConfigError):
        expected_items(valgus_rules.exercises["demo-squat"])


@pytest.mark.tc("PSTD-04")
def test_init_provenance_first_run_builds_src_refs_and_level_c() -> None:
    """Lần 1 dựng đúng 2 tham chiếu src-… đã bỏ dấu câu cuối, mức C và status draft."""
    doc, rules, _ = _base_provenance()
    parsed = parse_provenance(doc, rules)
    rep = parsed.exercises["demo-squat"].items["rep"]
    assert [cite.ref_id for cite in rep.literature] == ["src-demo-squat-1", "src-demo-squat-2"]
    assert parsed.references["src-demo-squat-1"].url == "https://example.com/squat"
    assert parsed.references["src-demo-squat-2"].url == "https://example.com/guide"
    assert rep.evidence_level == "C"
    assert rep.status == "draft"
    hold = parsed.exercises["demo-plank"].items["hold"]
    assert hold.threshold_fields == ()
    assert parsed.references["src-demo-plank-2"].url == "https://example.com/plank-guide"


def _fake_literature() -> dict[str, Any]:
    return {
        "version": 1,
        "references": {
            "paper2024": {
                "title": "Biomechanical Squat Depth",
                "authors": "Nguyen A",
                "year": 2024,
                "venue": "J Biomech",
                "url": "https://example.org/paper2024",
                "doi": "10.1000/test",
                "accessed": ACCESSED_DATE,
            }
        },
        "items": {
            "demo-squat": {
                "DEMO_BACK_ROUND": {
                    "angle_definition": "Góc thân và đùi tại hông theo tài liệu thử nghiệm.",
                    "literature": [
                        {
                            "ref_id": "paper2024",
                            "claim": "Góc gập thân dưới ngưỡng gây tải lưng.",
                            "locator": "Trang 4",
                        }
                    ],
                }
            }
        },
    }


def _seed_reviewed_file(out_path: Path, rules: PoseRules, raw_bytes: bytes) -> None:
    doc1 = init_provenance(ProvenanceInputs(rules, raw_bytes, None, None, ACCESSED_DATE))
    write_provenance(out_path, doc1)
    edited: dict[str, Any] = load_json_or_none(out_path) or {}
    edited["exercises"]["demo-squat"]["items"]["rep"]["status"] = "reviewed"
    write_provenance(out_path, edited)


@pytest.mark.tc("PSTD-04")
def test_init_provenance_run2_applies_literature_and_keeps_reviewed_status(tmp_path: Path) -> None:
    """Lần 2 giữ status đã sửa và lấy tài liệu + định nghĩa góc từ literature.json cho đúng item."""
    rules, raw_bytes = _sample_rules_and_bytes()
    out_path = tmp_path / "pose-rules-provenance.json"
    _seed_reviewed_file(out_path, rules, raw_bytes)

    doc2 = init_provenance(
        ProvenanceInputs(
            rules, raw_bytes, _fake_literature(), load_json_or_none(out_path), ACCESSED_DATE
        )
    )
    parsed2 = parse_provenance(doc2, rules)
    squat = parsed2.exercises["demo-squat"].items
    assert squat["rep"].status == "reviewed"
    assert [cite.ref_id for cite in squat["rep"].literature] == [
        "src-demo-squat-1",
        "src-demo-squat-2",
    ]
    assert squat["DEMO_BACK_ROUND"].angle_definition == (
        "Góc thân và đùi tại hông theo tài liệu thử nghiệm."
    )
    assert [cite.ref_id for cite in squat["DEMO_BACK_ROUND"].literature] == ["paper2024"]


@pytest.mark.tc("PSTD-04")
def test_init_provenance_run3_is_byte_identical_utf8_with_single_newline(tmp_path: Path) -> None:
    """Lần 3 không đổi đầu vào phải tạo file giống từng byte, UTF-8 không escape, 1 dòng mới cuối."""
    rules, raw_bytes = _sample_rules_and_bytes()
    out_path = tmp_path / "pose-rules-provenance.json"
    _seed_reviewed_file(out_path, rules, raw_bytes)

    lit = _fake_literature()
    doc2 = init_provenance(
        ProvenanceInputs(rules, raw_bytes, lit, load_json_or_none(out_path), ACCESSED_DATE)
    )
    write_provenance(out_path, doc2)
    bytes_run2 = out_path.read_bytes()

    doc3 = init_provenance(
        ProvenanceInputs(rules, raw_bytes, lit, load_json_or_none(out_path), ACCESSED_DATE)
    )
    dumped3 = dump_provenance(doc3)
    assert dumped3.encode("utf-8") == bytes_run2
    assert dumped3.endswith("\n")
    assert not dumped3.endswith("\n\n")
    assert "Góc thân và đùi tại hông" in dumped3


@pytest.mark.tc("PSTD-04")
def test_init_provenance_config_errors_and_load_json_or_none(tmp_path: Path) -> None:
    """Kiểm lỗi cấu hình: ngày sai, literature thiếu ref_id, source không có URL, JSON hỏng."""
    rules, raw_bytes = _sample_rules_and_bytes()
    with pytest.raises(EvalConfigError):
        init_provenance(ProvenanceInputs(rules, raw_bytes, None, None, "11/12/2026"))

    bad_lit = _fake_literature()
    bad_lit["references"] = {}
    with pytest.raises(EvalConfigError):
        init_provenance(ProvenanceInputs(rules, raw_bytes, bad_lit, None, ACCESSED_DATE))

    no_url_raw = _sample_rules_dict()
    no_url_raw["exercises"]["demo-squat"]["source"] = "Nguồn không chứa liên kết nào"
    no_url_rules = validate_pose_rules(no_url_raw)
    with pytest.raises(EvalConfigError):
        init_provenance(ProvenanceInputs(no_url_rules, raw_bytes, None, None, ACCESSED_DATE))

    assert load_json_or_none(tmp_path / "missing.json") is None
    corrupt = tmp_path / "corrupt.json"
    corrupt.write_text("{not-json", encoding="utf-8")
    with pytest.raises(EvalConfigError):
        load_json_or_none(corrupt)
