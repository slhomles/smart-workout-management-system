"""Nạp và tra cứu bản đồ nhãn lỗi EC3D sang kết quả mong đợi (spec §2.6, D15)."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from types import MappingProxyType

from app.eval.pose_data.errors import EvalConfigError, fail
from app.eval.standards.cli_io import read_required_json
from app.eval.standards.ec3d import Ec3dMap, load_ec3d_map

MISTAKES_MAP_PATH: Path = Path(__file__).parent / "maps" / "ec3d_mistakes.json"
OUTCOME_NONE = "none"
OUTCOME_UNCOVERED = "uncovered"
PARTIAL_ROM_CODE = "partial_rom"
_NON_CODE_OUTCOMES = frozenset({OUTCOME_NONE, OUTCOME_UNCOVERED})


@dataclass(frozen=True)
class MistakesMap:
    """Bản đồ bất biến ánh xạ bài tập/nhãn EC3D sang kết quả mong đợi và tra `act` từ `slug`."""

    outcomes: Mapping[str, Mapping[str, str]]
    slug_to_act: Mapping[str, str]

    def act_for_slug(self, slug: str, path: str) -> str:
        """Tra tên bài EC3D (`act`) từ `exercise_slug`; không có thì ném `EvalContractError`."""
        act = self.slug_to_act.get(slug)
        if act is None:
            fail(path, f"exercise_slug không có trong bản đồ EC3D: {slug!r}")
        return act

    def expected(self, act: str, label: str, path: str) -> str:
        """Tra kết quả mong đợi cho `(act, label)`; bài hoặc nhãn lạ ném `EvalContractError`."""
        act_labels = self.outcomes.get(act)
        if act_labels is None:
            fail(path, f"bài tập EC3D không có trong bản đồ nhãn: {act!r}")
        outcome = act_labels.get(label)
        if outcome is None:
            fail(path, f"nhãn EC3D không có trong bản đồ của {act}: {label!r}")
        return outcome

    def covered_codes(self, act: str) -> tuple[str, ...]:
        """Trả các mã lỗi được bao phủ của `act` (bỏ `none`/`uncovered`, bỏ trùng, sắp tăng dần)."""
        act_labels = self.outcomes.get(act)
        if act_labels is None:
            raise EvalConfigError(f"bài tập không có trong bản đồ nhãn: {act!r}")
        return tuple(sorted({val for val in act_labels.values() if val not in _NON_CODE_OUTCOMES}))


def expected_codes(outcome: str) -> tuple[str, ...]:
    """Đổi kết quả mong đợi sang tuple `expected_codes` của C4 (`none`/`uncovered` -> rỗng)."""
    if outcome in _NON_CODE_OUTCOMES:
        return ()
    return (outcome,)


def _parse_act_outcomes(act: object, raw_labels: object) -> Mapping[str, str]:
    if not isinstance(act, str) or not act.strip():
        raise EvalConfigError("tên bài tập trong bản đồ nhãn EC3D phải là chuỗi không rỗng")
    if not isinstance(raw_labels, dict):
        raise EvalConfigError(f"bảng nhãn của bài {act!r} phải là JSON object")
    cleaned: dict[str, str] = {}
    for label, outcome in raw_labels.items():
        if not isinstance(label, str) or not label.strip():
            raise EvalConfigError(f"nhãn trong bài {act!r} phải là chuỗi không rỗng")
        if not isinstance(outcome, str) or not outcome.strip():
            raise EvalConfigError(f"kết quả của {act}.{label} phải là chuỗi không rỗng")
        cleaned[label] = outcome
    return MappingProxyType(cleaned)


def _build_slug_to_act(
    outcomes: Mapping[str, Mapping[str, str]],
    ec3d_map: Ec3dMap,
) -> Mapping[str, str]:
    slug_to_act: dict[str, str] = {}
    for act in outcomes:
        if act not in ec3d_map.exercise_slug:
            raise EvalConfigError(f"bài tập {act!r} không có trong ec3d_map.exercise_slug")
        slug = ec3d_map.exercise_slug[act]
        if slug in slug_to_act:
            raise EvalConfigError(f"exercise_slug {slug!r} bị ánh xạ trùng nhiều bài tập EC3D")
        slug_to_act[slug] = act
    return MappingProxyType(slug_to_act)


def load_mistakes_map(
    path: Path | None = None,
    ec3d_map: Ec3dMap | None = None,
) -> MistakesMap:
    """Đọc và kiểm `maps/ec3d_mistakes.json` đối chiếu với `Ec3dMap`; lỗi cấu hình ném `EvalConfigError`."""
    map_path = MISTAKES_MAP_PATH if path is None else path
    raw = read_required_json(map_path)
    ec3d = load_ec3d_map() if ec3d_map is None else ec3d_map
    outcomes: dict[str, Mapping[str, str]] = {
        act: _parse_act_outcomes(act, labels) for act, labels in raw.items()
    }
    slug_to_act = _build_slug_to_act(outcomes, ec3d)
    return MistakesMap(outcomes=MappingProxyType(outcomes), slug_to_act=slug_to_act)
