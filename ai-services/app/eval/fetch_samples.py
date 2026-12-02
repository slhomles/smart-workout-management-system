"""Tải bộ video tập gym và ảnh thiết bị công khai (Creative Commons) để chạy test & benchmark AI thật.

Chạy từ `ai-services/`:
    python -m app.eval.fetch_samples --out-dir ../datasets
    python -m app.eval.fetch_samples --out-dir ../datasets --scan-only   # chỉ quét video người dùng tự bỏ vào
"""

from __future__ import annotations

import argparse
import json
import logging
import shutil
import subprocess
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

USER_AGENT = "SmartWorkoutEvalBot/1.0 (https://github.com/slhomles/smart-workout-management-system)"
DOWNLOAD_TIMEOUT_SECONDS = 60
FFMPEG_TIMEOUT_SECONDS = 120
DEFAULT_DATASETS_DIR = Path(__file__).resolve().parents[3] / "datasets"
VIDEO_EXTENSIONS = {".mp4", ".mov", ".webm", ".mkv", ".ogv"}


@dataclass(frozen=True)
class VideoSampleSpec:
    """Mô tả một video mẫu công khai cho benchmark pose."""

    sample_id: str
    exercise_slug: str
    filename: str
    urls: tuple[str, ...]
    license: str
    source_note: str
    clip_start_sec: float = 0.0
    clip_duration_sec: float = 15.0
    expected_reps: int | None = None


@dataclass(frozen=True)
class ImageSampleSpec:
    """Mô tả một ảnh thiết bị gym công khai cho benchmark classification."""

    sample_id: str
    expected_label: str
    filename: str
    urls: tuple[str, ...]
    license: str
    source_note: str


def _commons_url(filename: str) -> str:
    return f"https://commons.wikimedia.org/wiki/Special:FilePath/{urllib.parse.quote(filename)}"


DEFAULT_VIDEO_SAMPLES: tuple[VideoSampleSpec, ...] = (
    VideoSampleSpec(
        "squat_demo_cc", "barbell-back-squat", "squat_demo_cc.mp4",
        (_commons_url("Squat_-_exercise_demonstration_video.webm"),),
        "CC BY-SA 4.0", "Wikimedia Commons: Squat - exercise demonstration video", 0.0, 12.0,
    ),
    VideoSampleSpec(
        "overhead_press_cc", "overhead-press", "overhead_press_cc.mp4",
        (_commons_url("Shoulder_press_-_exercise_demonstration_video.webm"),),
        "CC BY-SA 4.0", "Wikimedia Commons: Shoulder press - exercise demonstration video", 0.0, 12.0,
    ),
    VideoSampleSpec(
        "deadlift_demo_cc", "conventional-deadlift", "deadlift_demo_cc.mp4",
        (_commons_url("Deadlift_-_exercise_demonstration_video.webm"), _commons_url("PesoMuerto.webm")),
        "CC BY-SA 4.0", "Wikimedia Commons: Deadlift - exercise demonstration video", 0.0, 12.0,
    ),
    VideoSampleSpec(
        "bicep_curl_cc", "barbell-curl", "bicep_curl_cc.mp4",
        (_commons_url("Muscle_Strengthening_at_Home_-_Bicep_Curls.webm"),),
        "CC BY-SA 4.0", "Wikimedia Commons: Muscle Strengthening at Home - Bicep Curls", 8.0, 12.0,
    ),
    VideoSampleSpec(
        "pushup_cc", "push-up", "pushup_cc.mp4",
        (_commons_url("Interval_Push-ups.webm"), _commons_url("Navy-seal-buds-training-push-ups.ogv")),
        "CC BY-SA 4.0", "Wikimedia Commons: Interval Push-ups", 2.0, 12.0,
    ),
    VideoSampleSpec(
        "lunge_cc", "walking-lunge", "lunge_cc.mp4",
        (_commons_url("Forward_lunge_training.webm"), _commons_url("Strength_Training_Circuit-_Forward_Lunge.webm")),
        "CC BY-SA 4.0", "Wikimedia Commons: Forward lunge training", 0.0, 12.0,
    ),
)

DEFAULT_IMAGE_SAMPLES: tuple[ImageSampleSpec, ...] = (
    ImageSampleSpec(
        "dumbbell_chrome", "dumbbell", "dumbbell_chrome.jpg",
        (_commons_url("Chrome_dumbbells.jpg"), _commons_url("Lifting_Dumbbell.jpg")),
        "CC BY-SA", "Wikimedia Commons: Chrome dumbbells",
    ),
    ImageSampleSpec(
        "dumbbell_gym", "dumbbell", "dumbbell_gym.jpg",
        (_commons_url("Dumbbells_in_a_local_Gym.jpg"),),
        "CC BY-SA", "Wikimedia Commons: Dumbbells in a local Gym",
    ),
    ImageSampleSpec(
        "barbell_olympic", "barbell", "barbell_olympic.jpg",
        (_commons_url("Olympic_barbell.jpg"), _commons_url("Man_lifting_a_heavy_barbell.jpg")),
        "CC BY-SA", "Wikimedia Commons: Olympic barbell",
    ),
    ImageSampleSpec(
        "pull_up_bar_real", "pull_up_bar", "pull_up_bar_real.jpg",
        (_commons_url("Pull-up_bar.JPG"), _commons_url("Extended-leg_pull-up.jpg")),
        "CC BY-SA", "Wikimedia Commons: Pull-up bar",
    ),
)


def _download_first_ok(urls: tuple[str, ...], dest: Path) -> str | None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    for url in urls:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=DOWNLOAD_TIMEOUT_SECONDS) as resp:
                dest.write_bytes(resp.read())
            if dest.stat().st_size > 1024:
                return url
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            logger.warning("download failed for %s (%s)", url, type(exc).__name__)
    return None


def _normalize_video(raw_path: Path, out_mp4: Path, start_sec: float, duration_sec: float) -> bool:
    """Chuẩn hoá video tải về thành MP4 H.264 tối đa 480p, giới hạn thời lượng để benchmark nhanh trên CPU."""
    if not shutil.which("ffmpeg"):
        raw_path.replace(out_mp4)
        return True
    proc = subprocess.run(
        [
            "ffmpeg", "-y", "-loglevel", "error",
            "-ss", f"{start_sec:.2f}", "-i", str(raw_path), "-t", f"{duration_sec:.2f}",
            "-vf", "scale='min(640,iw)':-2", "-r", "20",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", str(out_mp4),
        ],
        capture_output=True, text=True, timeout=FFMPEG_TIMEOUT_SECONDS, check=False,
    )
    raw_path.unlink(missing_ok=True)
    return proc.returncode == 0 and out_mp4.is_file() and out_mp4.stat().st_size > 1024


def fetch_video_samples(pose_dir: Path, force: bool = False) -> list[dict[str, Any]]:
    """Tải và chuẩn hoá toàn bộ video mẫu, trả danh sách bản ghi cho `manifest.json`."""
    pose_dir.mkdir(parents=True, exist_ok=True)
    entries: list[dict[str, Any]] = []
    for spec in DEFAULT_VIDEO_SAMPLES:
        target = pose_dir / spec.filename
        used_url = spec.urls[0]
        if force or not target.is_file():
            raw_tmp = pose_dir / f".raw_{spec.sample_id}"
            ok_url = _download_first_ok(spec.urls, raw_tmp)
            if ok_url is None:
                raw_tmp.unlink(missing_ok=True)
                continue
            used_url = ok_url
            if not _normalize_video(raw_tmp, target, spec.clip_start_sec, spec.clip_duration_sec):
                logger.warning("normalize failed for %s", spec.sample_id)
                continue
        entries.append(
            {
                "id": spec.sample_id,
                "exercise_slug": spec.exercise_slug,
                "file": spec.filename,
                "expected_reps": spec.expected_reps,
                "license": spec.license,
                "source": spec.source_note,
                "source_url": used_url,
            }
        )
    return entries


def fetch_image_samples(equip_dir: Path, force: bool = False) -> list[dict[str, Any]]:
    """Tải toàn bộ ảnh thiết bị gym mẫu, trả danh sách bản ghi cho `manifest.json`."""
    equip_dir.mkdir(parents=True, exist_ok=True)
    entries: list[dict[str, Any]] = []
    for spec in DEFAULT_IMAGE_SAMPLES:
        target = equip_dir / spec.filename
        used_url = spec.urls[0]
        if force or not target.is_file():
            ok_url = _download_first_ok(spec.urls, target)
            if ok_url is None:
                target.unlink(missing_ok=True)
                continue
            used_url = ok_url
        entries.append(
            {
                "id": spec.sample_id,
                "expected_label": spec.expected_label,
                "file": spec.filename,
                "license": spec.license,
                "source": spec.source_note,
                "source_url": used_url,
            }
        )
    return entries


def scan_user_videos(pose_dir: Path, existing_files: set[str]) -> list[dict[str, Any]]:
    """Quét thêm video người dùng tự bỏ vào `pose-references/` theo quy ước `<exercise_slug>__<tên>.mp4`."""
    custom: list[dict[str, Any]] = []
    if not pose_dir.is_dir():
        return custom
    for path in sorted(pose_dir.iterdir()):
        if not path.is_file() or path.suffix.lower() not in VIDEO_EXTENSIONS or path.name in existing_files:
            continue
        if "__" not in path.stem:
            continue
        slug = path.stem.split("__", 1)[0]
        custom.append(
            {
                "id": path.stem,
                "exercise_slug": slug,
                "file": path.name,
                "expected_reps": None,
                "license": "user-provided",
                "source": "Local user recording",
            }
        )
    return custom


def write_manifest(path: Path, key: str, items: list[dict[str, Any]]) -> None:
    """Ghi `manifest.json` (giữ lại các mục tùy chỉnh có sẵn nếu chưa trùng `file`)."""
    merged = list(items)
    if path.is_file():
        try:
            old = json.loads(path.read_text(encoding="utf-8")).get(key, [])
        except (ValueError, OSError):
            old = []
        known_files = {item["file"] for item in merged}
        for entry in old:
            if isinstance(entry, dict) and entry.get("file") not in known_files:
                if (path.parent / str(entry.get("file", ""))).is_file():
                    merged.append(entry)
    path.write_text(json.dumps({"version": 1, key: merged}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Tải hoặc quét dataset mẫu thật cho AI benchmark.")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_DATASETS_DIR, help="Thư mục datasets gốc")
    parser.add_argument("--force", action="store_true", help="Tải lại kể cả khi file đã tồn tại")
    parser.add_argument("--scan-only", action="store_true", help="Không tải mạng, chỉ quét file sẵn có")
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    pose_dir = args.out_dir / "pose-references"
    equip_dir = args.out_dir / "gym-equipment"

    videos = [] if args.scan_only else fetch_video_samples(pose_dir, force=args.force)
    videos.extend(scan_user_videos(pose_dir, {v["file"] for v in videos}))
    write_manifest(pose_dir / "manifest.json", "videos", videos)

    images = [] if args.scan_only else fetch_image_samples(equip_dir, force=args.force)
    write_manifest(equip_dir / "manifest.json", "images", images)

    print(f"Prepared {len(videos)} pose videos and {len(images)} equipment images in {args.out_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
