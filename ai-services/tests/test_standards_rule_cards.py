"""Unit test cho bộ sinh thẻ luật Markdown `rule_cards.py` (PSTD-11)."""

from __future__ import annotations

import copy
import re
from typing import Any

import pytest

from app.eval.pose_data.errors import EvalContractError
from app.eval.standards.calibration_v3 import NOTE_APPROX_PLANK_PIKE, NOTE_LUNGE_REP_ONLY
from app.eval.standards.proposals import MISSING_DATA_TEXT, PROPOSALS_SCHEMA, parse_proposals
from app.eval.standards.provenance import (
    Provenance,
    compute_evidence_level,
    expected_items,
    parse_provenance,
    rules_sha256,
)
from app.eval.standards.provenance_init import ProvenanceInputs, init_provenance
from app.eval.standards.rule_cards import render_rule_cards
from app.video_worker.rules import POSE_RULES_PATH, PoseRules, load_pose_rules

_ACCESSED = "2026-12-13"


def _load_real_rules() -> tuple[PoseRules, bytes]:
    return load_pose_rules(), POSE_RULES_PATH.read_bytes()


def _synthetic_references() -> dict[str, Any]:
    return {
        "ref-squat-biomech": {
            "title": "Squat Biomechanics Review",
            "authors": "NSCA Working Group",
            "year": 2020,
            "venue": "Journal of Strength Research",
            "url": "https://example.org/squat-biomech",
            "doi": None,
            "accessed": _ACCESSED,
        },
        "ref-doi-only": {
            "title": "Knee Kinematics Study",
            "authors": None,
            "year": None,
            "venue": None,
            "url": None,
            "doi": "10.1000/knee.study",
            "accessed": _ACCESSED,
        },
    }


def _synthetic_literature() -> dict[str, Any]:
    return {
        "version": 1,
        "references": _synthetic_references(),
        "items": {
            "barbell-back-squat": {
                "SQUAT_SHALLOW_DEPTH": {
                    "angle_definition": "Góc gối hông-gối-cổ chân tại đáy squat",
                    "literature": [
                        {
                            "ref_id": "ref-squat-biomech",
                            "claim": "Đùi song song sàn | góc gối <= 90°",
                            "locator": "mục 3.2",
                        },
                        {
                            "ref_id": "ref-doi-only",
                            "claim": "Ngưỡng bán phần 130° phân biệt rep nông",
                            "locator": "bảng 1",
                        },
                    ],
                },
            },
        },
    }


def _build_synthetic_provenance(rules: PoseRules, rules_bytes: bytes) -> Provenance:
    raw = init_provenance(
        ProvenanceInputs(
            rules=rules,
            rules_bytes=rules_bytes,
            literature=_synthetic_literature(),
            existing=None,
            accessed=_ACCESSED,
        )
    )
    exercises = raw["exercises"]
    assert isinstance(exercises, dict)
    shallow = exercises["barbell-back-squat"]["items"]["SQUAT_SHALLOW_DEPTH"]
    shallow["calibration"] = {
        "dataset": "ec3d",
        "split": "train",
        "n_videos": 6,
        "n_samples": 6,
        "method": "roc_youden",
        "auc": 0.85,
        "auc_ci95": [0.7, 0.95],
        "threshold_true_deg": 118.0,
        "threshold_measured_deg": 112.0,
        "run_id": "20261213-synth",
    }
    shallow["measurement_error"] = {
        "model_id": "blazepose-full@synth",
        "dataset": "penn_action",
        "mae_deg": 4.6,
        "loa_deg": [-9.0, 9.5],
        "run_id": "20261213-synth",
    }
    shallow["margin_deg_suggested"] = 5.0
    shallow["evidence_level"] = compute_evidence_level(shallow)
    return parse_provenance(raw, rules)


def _make_roc_point(threshold: float) -> dict[str, float]:
    return {
        "threshold": threshold,
        "tpr": 0.8,
        "fpr": 0.2,
        "precision": 0.8,
        "recall": 0.8,
        "f1": 0.8,
    }


def _make_rom_proposal_item() -> dict[str, Any]:
    return {
        "exercise_slug": "barbell-back-squat",
        "item_key": "rep",
        "measurement": "angle:hip-knee-ankle",
        "field": "flexed_deg",
        "current_value": 90.0,
        "rom": {
            "dataset": "penn_action",
            "split": "train",
            "n_videos": 4,
            "n_samples": 120,
            "p10": 82.5,
            "p50": 95.0,
            "p90": 168.0,
            "suggested": {"extended_deg": 163.0, "flexed_deg": 87.5, "partial_deg": 125.0},
        },
        "roc": None,
        "true_value_suggested": 87.5,
        "mapped_measured": 84.0,
        "margin_deg_suggested": 4.0,
        "measurement_error": {
            "mae_deg": 4.1,
            "loa_deg": [-8.2, 8.0],
            "dataset": "penn_action",
        },
        "evidence_level_suggested": "B",
        "notes": [],
    }


def _make_unmapped_roc_proposal_item() -> dict[str, Any]:
    return {
        "exercise_slug": "barbell-back-squat",
        "item_key": "SQUAT_BACK_ROUNDING",
        "measurement": "angle:shoulder-hip-knee",
        "field": "min_deg",
        "current_value": 40.0,
        "rom": None,
        "roc": {
            "dataset": "ec3d",
            "split": "train",
            "act": "SQUAT",
            "positive_label": "front_bent",
            "feature": "min(angle:shoulder-hip-knee)",
            "direction": "less",
            "approximate": False,
            "subjects": ["Hugues", "Isinsu"],
            "n_pos": 4,
            "n_neg": 5,
            "auc": 0.78,
            "auc_ci95": None,
            "youden": _make_roc_point(48.0),
            "f1": _make_roc_point(46.0),
        },
        "true_value_suggested": 48.0,
        "mapped_measured": None,
        "margin_deg_suggested": None,
        "measurement_error": None,
        "evidence_level_suggested": "A",
        "notes": ["unmapped"],
    }


def _build_synthetic_proposals(rules_bytes: bytes) -> dict[str, Any]:
    return parse_proposals({
        "schema": PROPOSALS_SCHEMA,
        "rules_sha256": rules_sha256(rules_bytes),
        "metrics_model_id": "blazepose-full@synth",
        "run_id": "20261213-synth",
        "items": [_make_rom_proposal_item(), _make_unmapped_roc_proposal_item()],
        "uncovered": [{"act": "SQUAT", "label": "feet_too_wide"}],
    })


def _extract_section(markdown: str, heading: str, next_prefix: str = "\n## ") -> str:
    start = markdown.index(heading)
    end = markdown.find(next_prefix, start + len(heading))
    return markdown[start:] if end == -1 else markdown[start:end]


def _extract_card(markdown: str, slug: str) -> str:
    heading = f"\n### {slug}\n"
    start = markdown.index(heading) + 1
    match = re.search(r"\n(?:###|##) ", markdown[start + len(heading) - 1 :])
    if match is None:
        return markdown[start:]
    return markdown[start : start + len(heading) - 1 + match.start()]


def _shuffle_dict_keys(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {k: _shuffle_dict_keys(obj[k]) for k in reversed(list(obj.keys()))}
    if isinstance(obj, list):
        return [_shuffle_dict_keys(v) for v in obj]
    return obj


def _count_evidence_levels(prov: Provenance) -> dict[str, int]:
    counts = {"A": 0, "B": 0, "C": 0}
    for ex in prov.exercises.values():
        for item in ex.items.values():
            counts[item.evidence_level] += 1
    return counts


@pytest.mark.tc("PSTD-11")
def test_render_rule_cards_contains_15_sorted_cards_and_header() -> None:
    """Sinh đúng 15 thẻ bài theo thứ tự slug, tiêu đề phương pháp 3 lớp và đúng 1 newline cuối."""
    rules, rules_bytes = _load_real_rules()
    prov = _build_synthetic_provenance(rules, rules_bytes)
    proposals = _build_synthetic_proposals(rules_bytes)

    md = render_rule_cards(rules, prov, proposals)
    card_slugs = re.findall(r"^### ([a-z0-9-]+)$", md, flags=re.MULTILINE)

    assert md.startswith("# Bộ tiêu chuẩn bài tập\n")
    assert prov.rules_sha256 in md
    assert "## Phương pháp 3 lớp" in md
    assert len(card_slugs) == 15
    assert card_slugs == sorted(rules.exercises)
    assert md.endswith("\n")
    assert not md.endswith("\n\n")


@pytest.mark.tc("PSTD-11")
def test_render_rule_cards_matrix_lists_all_slugs_and_accurate_counts() -> None:
    """Ma trận mức bằng chứng có đủ 15 bài, SQUAT_SHALLOW_DEPTH mức A và tổng A/B/C khớp."""
    rules, rules_bytes = _load_real_rules()
    prov = _build_synthetic_provenance(rules, rules_bytes)

    md = render_rule_cards(rules, prov, _build_synthetic_proposals(rules_bytes))
    matrix = _extract_section(md, "## Ma trận mức bằng chứng")
    shallow_lines = [ln for ln in matrix.splitlines() if "SQUAT_SHALLOW_DEPTH" in ln]
    counts = _count_evidence_levels(prov)

    assert all(f"`{slug}`" in matrix for slug in sorted(rules.exercises))
    assert len(shallow_lines) == 1
    assert "| A |" in shallow_lines[0]
    assert f"A: {counts['A']} · B: {counts['B']} · C: {counts['C']}" in matrix


@pytest.mark.tc("PSTD-11")
def test_render_rule_cards_squat_proposals_and_evidence_cells() -> None:
    """Thẻ squat hiển thị đề xuất (kể cả mapped None), ROM, AUC, MAE và margin."""
    rules, rules_bytes = _load_real_rules()
    prov = _build_synthetic_provenance(rules, rules_bytes)
    proposals = _build_synthetic_proposals(rules_bytes)

    squat_card = _extract_card(render_rule_cards(rules, prov, proposals), "barbell-back-squat")

    assert "87.50 → 84.00" in squat_card
    assert f"48.00 → {MISSING_DATA_TEXT}" in squat_card
    assert "ROM p10/p50/p90 = 82.50 / 95.00 / 168.00" in squat_card
    assert "AUC = 0.85 [0.70, 0.95]" in squat_card
    assert f"AUC = 0.78 [{MISSING_DATA_TEXT}]" in squat_card
    assert "MAE = 4.60° (LoA -9.00, 9.50)" in squat_card
    assert "margin đề xuất = 5.00°" in squat_card


@pytest.mark.tc("PSTD-11")
def test_render_rule_cards_escapes_pipe_and_adds_plank_lunge_notes() -> None:
    """Escape `|` trong claim, giữ dòng `hold` với Field `—` và ghi chú plank/walking-lunge."""
    rules, rules_bytes = _load_real_rules()
    prov = _build_synthetic_provenance(rules, rules_bytes)

    md = render_rule_cards(rules, prov, _build_synthetic_proposals(rules_bytes))
    squat_card = _extract_card(md, "barbell-back-squat")
    plank_card = _extract_card(md, "plank")
    lunge_card = _extract_card(md, "walking-lunge")
    plank_keys = list(expected_items(rules.exercises["plank"]))
    positions = [plank_card.index(f"| `{key}` |") for key in plank_keys]

    assert r"Đùi song song sàn \| góc gối <= 90° [ref-squat-biomech], mục 3.2" in squat_card
    assert "[ref-doi-only], bảng 1" in squat_card
    assert NOTE_APPROX_PLANK_PIKE in plank_card
    assert "| `hold` | — |" in plank_card
    assert NOTE_LUNGE_REP_ONLY in lunge_card
    assert positions == sorted(positions)


@pytest.mark.tc("PSTD-11")
def test_render_rule_cards_references_without_none_and_proposals_none() -> None:
    """Danh sách tham khảo không chứa `None`; `proposals=None` vẫn chạy và ghi chưa có số liệu."""
    rules, rules_bytes = _load_real_rules()
    prov = _build_synthetic_provenance(rules, rules_bytes)

    md = render_rule_cards(rules, prov, None)
    refs_section = _extract_section(md, "## Tài liệu tham khảo")

    assert "- [ref-squat-biomech] NSCA Working Group. Squat Biomechanics Review." in refs_section
    assert "Journal of Strength Research, 2020. https://example.org/squat-biomech." in refs_section
    assert f"Truy cập {_ACCESSED}." in refs_section
    assert "- [ref-doi-only] Knee Kinematics Study. 10.1000/knee.study." in refs_section
    assert "None" not in refs_section
    assert MISSING_DATA_TEXT in md


@pytest.mark.tc("PSTD-11")
def test_render_rule_cards_missing_provenance_and_empty_references() -> None:
    """Bài/item thiếu trong provenance và references rỗng đều ghi 'chưa có số liệu'."""
    rules, rules_bytes = _load_real_rules()
    empty_prov = Provenance(
        version=1,
        rules_sha256=rules_sha256(rules_bytes),
        references={},
        exercises={},
    )

    md = render_rule_cards(rules, empty_prov, None)
    matrix = _extract_section(md, "## Ma trận mức bằng chứng")
    refs_section = _extract_section(md, "## Tài liệu tham khảo")

    assert "A: 0 · B: 0 · C: 0" in matrix
    assert f"| `plank` | `hold` | {MISSING_DATA_TEXT} | {MISSING_DATA_TEXT} |" in matrix
    assert refs_section.strip().splitlines()[-1] == MISSING_DATA_TEXT


@pytest.mark.tc("PSTD-11")
def test_render_rule_cards_deterministic_and_validates_proposals() -> None:
    """Hai lần gọi và khi đảo thứ tự khoá/items proposals giống từng byte; proposals sai ném lỗi."""
    rules, rules_bytes = _load_real_rules()
    prov = _build_synthetic_provenance(rules, rules_bytes)
    proposals = _build_synthetic_proposals(rules_bytes)

    first = render_rule_cards(rules, prov, proposals)
    second = render_rule_cards(rules, prov, proposals)
    reordered = _shuffle_dict_keys(copy.deepcopy(proposals))
    reordered["items"] = list(reversed(reordered["items"]))
    third = render_rule_cards(rules, prov, reordered)

    assert first == second
    assert first == third
    with pytest.raises(EvalContractError):
        render_rule_cards(rules, prov, {"schema": "wrong"})
