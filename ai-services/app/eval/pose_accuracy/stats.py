"""Thống kê theo cụm: bootstrap CI 95% và kiểm định đổi dấu so sánh cặp (spec §2.4)."""

from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass

import numpy as np

from app.eval.pose_data.errors import EvalConfigError

EXACT_MAX_CLUSTERS = 16
SIGN_FLIP_MC_DRAWS = 10_000
CI_LOWER_PCT = 2.5
CI_UPPER_PCT = 97.5
SIGN_FLIP_TOL = 1e-12
METHOD_SIGN_FLIP_EXACT = "sign_flip_exact"
METHOD_SIGN_FLIP_MC = "sign_flip_monte_carlo"


@dataclass(frozen=True)
class CI:
    """Giá trị ước lượng và khoảng tin cậy 95% theo phân vị bootstrap."""

    value: float | None
    lo: float | None
    hi: float | None
    insufficient: bool

    def to_json_dict(self) -> dict[str, float | None]:
        """Xuất dạng C7 `{"value", "lo", "hi"}` (nơi gọi tự ghi `insufficient` nếu cần)."""
        return {"value": self.value, "lo": self.lo, "hi": self.hi}


@dataclass(frozen=True)
class Comparison:
    """Kết quả so sánh cặp theo cụm giữa hai bộ chỉ số (`a - b`)."""

    n_pairs: int
    mean_diff: float | None
    ci95: tuple[float, float] | None
    p_value: float | None
    method: str
    n_boot: int
    seed: int


def cluster_key(video_id: str | None, sample_id: str) -> str:
    """Trả khoá cụm: `video_id` nếu có, ngược lại `sample_id` (mỗi ảnh COCO là một cụm)."""
    return sample_id if video_id is None else video_id


def _validate_n_boot(n_boot: int) -> None:
    if n_boot < 1:
        raise EvalConfigError(f"n_boot phải >= 1, nhận {n_boot}")


def bootstrap_ci(
    values_by_cluster: Mapping[str, Sequence[float]],
    statistic: Callable[[np.ndarray], float],
    n_boot: int = 1000,
    seed: int = 0,
) -> CI:
    """Tính ước lượng điểm và CI 95% bằng bootstrap lấy mẫu lại theo cụm (cụm = video/ảnh)."""
    _validate_n_boot(n_boot)
    clusters = [
        np.asarray(values_by_cluster[key], dtype=np.float64)
        for key in sorted(values_by_cluster)
        if len(values_by_cluster[key]) > 0
    ]
    if not clusters:
        return CI(value=None, lo=None, hi=None, insufficient=True)

    point_value = float(statistic(np.concatenate(clusters)))
    n_clusters = len(clusters)
    if n_clusters < 2:
        return CI(value=point_value, lo=None, hi=None, insufficient=True)

    rng = np.random.default_rng(seed)
    draws = rng.integers(0, n_clusters, size=(n_boot, n_clusters))
    samples = np.empty(n_boot, dtype=np.float64)
    for idx, chosen in enumerate(draws):
        merged = np.concatenate([clusters[int(c)] for c in chosen])
        samples[idx] = float(statistic(merged))

    lo, hi = np.percentile(samples, [CI_LOWER_PCT, CI_UPPER_PCT])
    return CI(value=point_value, lo=float(lo), hi=float(hi), insufficient=False)


def _bootstrap_diff_ci(diffs: np.ndarray, n_boot: int, seed: int) -> tuple[float, float] | None:
    n_pairs = diffs.size
    if n_pairs < 2:
        return None
    rng = np.random.default_rng(seed)
    draws = rng.integers(0, n_pairs, size=(n_boot, n_pairs))
    boot_means = diffs[draws].mean(axis=1)
    lo, hi = np.percentile(boot_means, [CI_LOWER_PCT, CI_UPPER_PCT])
    return (float(lo), float(hi))


def _sign_flip_exact(diffs: np.ndarray, t_obs: float) -> float:
    n = diffs.size
    # Liệt kê đủ 2^n tổ hợp dấu bằng mặt nạ bit để tránh vòng lặp Python dài khi n = 16.
    masks = np.arange(1 << n, dtype=np.uint32)[:, None]
    bits = (masks >> np.arange(n, dtype=np.uint32)) & 1
    signs = bits.astype(np.float64) * 2.0 - 1.0
    t_perm = np.abs((signs @ diffs) / n)
    exceeds = int(np.sum(t_perm >= t_obs - SIGN_FLIP_TOL))
    return exceeds / float(1 << n)


def _sign_flip_monte_carlo(diffs: np.ndarray, t_obs: float, seed: int) -> float:
    rng = np.random.default_rng(seed)
    signs = (rng.integers(0, 2, size=(SIGN_FLIP_MC_DRAWS, diffs.size), dtype=np.int8) * 2 - 1)
    t_perm = np.abs((signs @ diffs) / diffs.size)
    exceeds = int(np.sum(t_perm >= t_obs - SIGN_FLIP_TOL))
    # Công thức Phipson–Smyth `(b + 1) / (N + 1)` để p-value Monte Carlo không bao giờ bằng 0 tuyệt đối.
    return (exceeds + 1) / float(SIGN_FLIP_MC_DRAWS + 1)


def _sign_flip_pvalue(diffs: np.ndarray, t_obs: float, seed: int) -> tuple[float, str]:
    if diffs.size <= EXACT_MAX_CLUSTERS:
        return _sign_flip_exact(diffs, t_obs), METHOD_SIGN_FLIP_EXACT
    return _sign_flip_monte_carlo(diffs, t_obs, seed), METHOD_SIGN_FLIP_MC


def paired_compare(
    a_by_cluster: Mapping[str, float],
    b_by_cluster: Mapping[str, float],
    n_boot: int = 1000,
    seed: int = 0,
) -> Comparison:
    """So sánh cặp theo cụm: hiệu trung bình `a - b`, CI bootstrap và p-value đổi dấu hai phía."""
    _validate_n_boot(n_boot)
    common_keys = sorted(set(a_by_cluster).intersection(b_by_cluster))
    n_pairs = len(common_keys)
    if n_pairs == 0:
        return Comparison(
            n_pairs=0,
            mean_diff=None,
            ci95=None,
            p_value=None,
            method=METHOD_SIGN_FLIP_EXACT,
            n_boot=n_boot,
            seed=seed,
        )

    diffs = np.array(
        [float(a_by_cluster[key]) - float(b_by_cluster[key]) for key in common_keys],
        dtype=np.float64,
    )
    mean_diff = float(np.mean(diffs))
    ci95 = _bootstrap_diff_ci(diffs, n_boot, seed)
    p_value, method = _sign_flip_pvalue(diffs, abs(mean_diff), seed)
    return Comparison(
        n_pairs=n_pairs,
        mean_diff=mean_diff,
        ci95=ci95,
        p_value=p_value,
        method=method,
        n_boot=n_boot,
        seed=seed,
    )
