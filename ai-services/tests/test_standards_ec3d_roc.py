"""Unit test cho adapter EC3D an toàn (`ec3d.py`) và thống kê ROC (`roc.py`)."""

import json
import os
import pickle
from pathlib import Path

import numpy as np
import pytest

from app.eval.pose_data.errors import EvalConfigError, EvalContractError
from app.eval.standards.ec3d import (
    UnsafePickleError,
    inspect_pickle,
    load_ec3d,
    load_ec3d_map,
)
from app.eval.standards.roc import RocResult, auc, best_threshold

EXPECTED_ROC_KEYS = frozenset({
    "auc",
    "threshold",
    "tpr",
    "fpr",
    "precision",
    "recall",
    "f1",
    "n_pos",
    "n_neg",
})


class _MaliciousPayload:
    """Đối tượng thử nghiệm pickle độc gọi `os.system` trong `__reduce__`."""

    def __init__(self, command: str) -> None:
        self.command = command

    def __reduce__(self) -> tuple[object, tuple[str]]:
        return (os.system, (self.command,))


def _make_pose_frame(base: float) -> np.ndarray:
    """Tạo khung `(3, 25)` float64 sao cho mỗi khớp BODY_25 có toạ độ phân biệt theo chỉ số."""
    joint_ids = np.arange(25, dtype=np.float64)
    return np.vstack([base + joint_ids, base + joint_ids + 0.1, base + joint_ids + 0.2])


def _build_synthetic_ec3d(path: Path) -> Path:
    """Ghi file pickle EC3D tổng hợp gồm 4 người, 3 bài, nhãn `10` và khung xáo thứ tự."""
    # Khung của SQUAT/Hugues/1/1 cố ý đặt "10", "2", "1" để bắt lỗi sắp theo chuỗi.
    rows = [
        (["SQUAT", "Hugues", "1", "1", "10"], 300.0),
        (["SQUAT", "Hugues", "1", "1", "2"], 200.0),
        (["SQUAT", "Hugues", "1", "1", "1"], 100.0),
        (["SQUAT", "Hugues", "10", "1", "0"], 900.0),
        (["SQUAT", "Hugues", "10", "1", "1"], 910.0),
        (["Lunges", "Isinsu", "4", "2", "0"], 400.0),
        (["Plank", "Sena", "7", "1", "0"], 500.0),
        (["SQUAT", "Vidit", "5", "3", "0"], 600.0),
    ]
    labels = np.array([row[0] for row in rows], dtype="<U16")
    poses = np.stack([_make_pose_frame(row[1]) for row in rows], axis=0)
    with path.open("wb") as handle:
        pickle.dump({"labels": labels, "poses": poses}, handle)
    return path


def _assert_roc_metrics(result: RocResult, expected: dict[str, float | int]) -> None:
    """So khớp các trường số của `RocResult` với kết quả tính tay."""
    actual = result.to_dict()
    assert set(actual.keys()) == EXPECTED_ROC_KEYS
    assert actual["n_pos"] == expected["n_pos"]
    assert actual["n_neg"] == expected["n_neg"]
    for key in ("auc", "threshold", "tpr", "fpr", "precision", "recall", "f1"):
        assert actual[key] == pytest.approx(expected[key], abs=1e-6)


@pytest.mark.tc("PSTD-01")
def test_load_ec3d_valid_pickle_extracts_sw12_and_sorts_frames(tmp_path: Path) -> None:
    """Nạp đúng số chuỗi (bỏ nhãn 10), `joints3d` dạng `(T, 12, 3)` theo `sw12_index` và khung sắp số học."""
    mapping = load_ec3d_map()
    sequences = load_ec3d(_build_synthetic_ec3d(tmp_path / "ec3d.pkl"), mapping)

    assert len(sequences) == 4
    by_id = {seq.sequence_id: seq for seq in sequences}
    hugues_seq = by_id["ec3d:SQUAT:Hugues:1:1"]
    assert hugues_seq.joints3d.shape == (3, 12, 3)
    assert hugues_seq.joints3d.dtype == np.float64
    # Khung sắp số học 1 -> 2 -> 10 tương ứng base 100 -> 200 -> 300; khớp SW12 lấy đúng chỉ số `sw12_index`.
    expected_x = np.array(
        [[base + idx for idx in mapping.sw12_index] for base in (100.0, 200.0, 300.0)],
        dtype=np.float64,
    )
    assert np.allclose(hugues_seq.joints3d[:, :, 0], expected_x)
    assert [seq.sequence_id for seq in sequences] == sorted(by_id.keys())


@pytest.mark.tc("PSTD-01")
def test_load_ec3d_valid_pickle_maps_metadata_and_splits(tmp_path: Path) -> None:
    """Gán đúng `exercise_slug`, `label_name`, `fps`, chia `Vidit` vào `test` và bỏ nhãn `10`."""
    mapping = load_ec3d_map()
    sequences = load_ec3d(_build_synthetic_ec3d(tmp_path / "ec3d.pkl"), mapping)
    by_subject = {seq.subject_id: seq for seq in sequences}

    assert "10" not in {seq.label for seq in sequences}
    assert {name: seq.split for name, seq in by_subject.items()} == {
        "Hugues": "train",
        "Isinsu": "train",
        "Sena": "train",
        "Vidit": "test",
    }
    assert (by_subject["Isinsu"].exercise_slug, by_subject["Isinsu"].label_name) == (
        "walking-lunge",
        "not_low_enough",
    )
    assert (by_subject["Sena"].exercise_slug, by_subject["Sena"].fps) == ("plank", 30.0)


@pytest.mark.tc("PSTD-01")
def test_inspect_pickle_clean_file_lists_three_numpy_globals(tmp_path: Path) -> None:
    """`inspect_pickle` chỉ thấy đúng 3 global numpy trên pickle sạch mà không nạp."""
    pkl_path = _build_synthetic_ec3d(tmp_path / "clean.pkl")
    found = inspect_pickle(pkl_path)

    assert found == [
        "numpy.core.multiarray._reconstruct",
        "numpy.dtype",
        "numpy.ndarray",
    ]


@pytest.mark.tc("PSTD-01")
def test_load_ec3d_malicious_pickle_blocks_execution(tmp_path: Path) -> None:
    """Pickle chứa `os.system` bị chặn bằng `UnsafePickleError` và lệnh hệ thống không chạy."""
    pwned = tmp_path / "pwned"
    evil_path = tmp_path / "evil.pkl"
    with evil_path.open("wb") as handle:
        pickle.dump(_MaliciousPayload(f"touch {pwned}"), handle)

    found = inspect_pickle(evil_path)
    assert any("system" in item for item in found)
    with pytest.raises(UnsafePickleError):
        load_ec3d(evil_path, load_ec3d_map())
    assert not pwned.exists()


@pytest.mark.tc("PSTD-01")
def test_load_ec3d_map_missing_key_or_file_raises_config_error(tmp_path: Path) -> None:
    """Thiếu file hoặc thiếu `sw12_index` ném `EvalConfigError`; bản đồ mặc định có `Vidit` ở `test`."""
    default_map = load_ec3d_map()
    assert default_map.split["test"] == ("Vidit",)

    with pytest.raises(EvalConfigError):
        load_ec3d_map(tmp_path / "missing.json")

    bad_map = {
        "joint_layout": "openpose_body25",
        "up_axis": 2,
        "fps": 30,
        "labels": {"1": "correct"},
        "excluded_labels": ["10"],
        "exercise_slug": {"SQUAT": "barbell-back-squat"},
        "split": {"train": ["Hugues"], "test": ["Vidit"]},
    }
    bad_path = tmp_path / "bad_ec3d.json"
    bad_path.write_text(json.dumps(bad_map), encoding="utf-8")
    with pytest.raises(EvalConfigError, match="sw12_index"):
        load_ec3d_map(bad_path)


@pytest.mark.tc("PSTD-01")
def test_load_ec3d_invalid_shape_or_unknown_act_raises_error(tmp_path: Path) -> None:
    """Sai kích thước `poses` ném `EvalContractError`; `act` lạ ném `EvalConfigError`."""
    mapping = load_ec3d_map()
    bad_shape_path = tmp_path / "bad_shape.pkl"
    with bad_shape_path.open("wb") as handle:
        pickle.dump(
            {"labels": np.array([["SQUAT", "Hugues", "1", "1", "0"]]), "poses": np.zeros((1, 2, 25))},
            handle,
        )
    with pytest.raises(EvalContractError) as exc_info:
        load_ec3d(bad_shape_path, mapping)
    assert exc_info.value.path == "poses"

    unknown_act_path = tmp_path / "unknown_act.pkl"
    with unknown_act_path.open("wb") as handle:
        pickle.dump(
            {"labels": np.array([["DEADLIFT", "Hugues", "1", "1", "0"]]), "poses": np.zeros((1, 3, 25))},
            handle,
        )
    with pytest.raises(EvalConfigError, match="DEADLIFT"):
        load_ec3d(unknown_act_path, mapping)


@pytest.mark.tc("PSTD-09")
def test_auc_greater_and_ties_match_hand_calculation() -> None:
    """Mann–Whitney AUC khớp tính tay cho ca thường, ca có hoà (0,5) và lỗi khi rỗng."""
    # pos=[3,4,5], neg=[1,2,3.5]: 8 cặp pos>neg, 0 cặp hoà, tổng 9 cặp -> 8/9 ≈ 0.8889.
    assert auc([3, 4, 5], [1, 2, 3.5]) == pytest.approx(8 / 9, abs=1e-4)
    # pos=[2,2,4], neg=[1,2,3]: (2>1)*2 + (2==2)*2*0.5 + (4>1,2,3)*3 = 2 + 1 + 3 = 6/9 = 2/3.
    assert auc([2.0, 2.0, 4.0], [1.0, 2.0, 3.0]) == pytest.approx(2 / 3, abs=1e-6)
    # Toàn bộ hoà: 4 cặp đều bằng nhau -> 4*0.5 / 4 = 0.5.
    assert auc([2.0, 2.0], [2.0, 2.0]) == pytest.approx(0.5, abs=1e-6)
    with pytest.raises(ValueError):
        auc([], [1.0])


@pytest.mark.tc("PSTD-09")
def test_best_threshold_greater_youden_and_f1_match_hand_calculation() -> None:
    """Chiều `greater` trên pos=[3,4,5], neg=[1,2,3.5]: Youden hoà t=3 và t=4 chọn t=3; F1 chọn t=3."""
    # t=3: tp=3, fp=1 -> tpr=1, fpr=1/3, J=2/3, P=0.75, R=1, F1=6/7.
    # t=4: tp=2, fp=0 -> tpr=2/3, fpr=0, J=2/3 (hoà t=3 -> chọn ngưỡng nhỏ nhất 3.0), F1=0.8.
    expected = {
        "auc": 8 / 9,
        "threshold": 3.0,
        "tpr": 1.0,
        "fpr": 1 / 3,
        "precision": 0.75,
        "recall": 1.0,
        "f1": 6 / 7,
        "n_pos": 3,
        "n_neg": 3,
    }
    _assert_roc_metrics(best_threshold([3, 4, 5], [1, 2, 3.5], "greater", "youden"), expected)
    _assert_roc_metrics(best_threshold([3, 4, 5], [1, 2, 3.5], "greater", "f1"), expected)


@pytest.mark.tc("PSTD-09")
def test_best_threshold_less_youden_and_f1_match_hand_calculation() -> None:
    """Chiều `less` (đảo dấu dữ liệu): Youden hoà t=-4 và t=-3 chọn t=-4; F1 chọn t=-3."""
    pos = [-5.0, -4.0, -3.0]
    neg = [-3.5, -2.0, -1.0]
    # t=-4 (value <= -4): tp=2, fp=0 -> tpr=2/3, fpr=0, J=2/3, P=1.0, R=2/3, F1=0.8.
    # t=-3 (value <= -3): tp=3, fp=1 -> tpr=1.0, fpr=1/3, J=2/3 (hoà -> chọn nhỏ nhất -4.0), P=0.75, R=1.0, F1=6/7.
    _assert_roc_metrics(
        best_threshold(pos, neg, "less", "youden"),
        {
            "auc": 8 / 9,
            "threshold": -4.0,
            "tpr": 2 / 3,
            "fpr": 0.0,
            "precision": 1.0,
            "recall": 2 / 3,
            "f1": 0.8,
            "n_pos": 3,
            "n_neg": 3,
        },
    )
    _assert_roc_metrics(
        best_threshold(pos, neg, "less", "f1"),
        {
            "auc": 8 / 9,
            "threshold": -3.0,
            "tpr": 1.0,
            "fpr": 1 / 3,
            "precision": 0.75,
            "recall": 1.0,
            "f1": 6 / 7,
            "n_pos": 3,
            "n_neg": 3,
        },
    )


@pytest.mark.tc("PSTD-09")
def test_best_threshold_f1_tie_selects_smallest_and_rejects_invalid_args() -> None:
    """Hoà F1 chọn ngưỡng nhỏ nhất; `direction`/`criterion` lạ ném `ValueError`."""
    # pos=[2,4], neg=[2,3], greater:
    # t=2: tp=2, fp=2 -> P=0.5, R=1.0, F1=2/3; t=3: tp=1, fp=1 -> F1=0.5; t=4: tp=1, fp=0 -> P=1.0, R=0.5, F1=2/3.
    # AUC: (2==2: 0.5, 2<3: 0, 4>2: 1, 4>3: 1) -> 2.5 / 4 = 0.625.
    _assert_roc_metrics(
        best_threshold([2.0, 4.0], [2.0, 3.0], "greater", "f1"),
        {
            "auc": 0.625,
            "threshold": 2.0,
            "tpr": 1.0,
            "fpr": 1.0,
            "precision": 0.5,
            "recall": 1.0,
            "f1": 2 / 3,
            "n_pos": 2,
            "n_neg": 2,
        },
    )
    with pytest.raises(ValueError):
        best_threshold([1.0], [0.0], "unknown", "youden")
    with pytest.raises(ValueError):
        best_threshold([1.0], [0.0], "greater", "unknown")
