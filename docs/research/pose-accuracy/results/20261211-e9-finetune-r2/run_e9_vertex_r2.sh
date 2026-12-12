#!/usr/bin/env bash
set -euo pipefail

BUCKET="smart-workout-ml-asia-southeast1-831135"
RUN_NAME="yolov8n-pose-penn-20261211-r2"
PREV_RUN="/gcs/${BUCKET}/runs/yolov8n-pose-penn-20261211"
GCS_RUN="/gcs/${BUCKET}/runs/${RUN_NAME}"
WORK="/tmp/work"
export AI_EVAL_PUBLIC_DATA_DIR="${WORK}/data"
export YOLO_AUTOINSTALL="false"
export PYTHONUNBUFFERED="1"

SYNC_PID=""
cleanup() {
  if [ -n "${SYNC_PID}" ]; then
    kill "${SYNC_PID}" 2>/dev/null || true
    wait "${SYNC_PID}" 2>/dev/null || true
  fi
}
trap cleanup EXIT

mkdir -p "${WORK}/repo" "${WORK}/data/raw" "${WORK}/weights" "${WORK}/yolo_train" "${WORK}/train_out" "${WORK}/eval_out"
mkdir -p "${GCS_RUN}/checkpoints"

log() { echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] $*"; }

log "=== STAGE 0: HARDWARE & PYTHON ==="
nvidia-smi
nproc
free -h
python --version
df -h /tmp /dev/shm

log "=== STAGE 1: INSTALL PINNED DEPS ==="
pip install --no-cache-dir \
  fastapi==0.115.0 pydantic==2.9.0 pydantic-settings==2.5.0 httpx==0.27.0 \
  numpy==1.26.4 Pillow==10.4.0 ultralytics==8.2.0 scipy==1.13.1 matplotlib==3.9.0
pip uninstall -y opencv-python || true
pip install --no-cache-dir --force-reinstall --no-deps opencv-python-headless==4.10.0.84

cp "/gcs/${BUCKET}/code/train.py" "${WORK}/train.py"
sha256sum "${WORK}/train.py"
python - <<'PY'
import importlib.util, torch, ultralytics, numpy, cv2, scipy, matplotlib
spec = importlib.util.spec_from_file_location("sw_train", "/tmp/work/train.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
mod._disable_external_callbacks(ultralytics)
import ultralytics.utils.callbacks.raytune as rt
assert rt.callbacks == {}, f"Expected empty raytune callbacks, got {rt.callbacks}"
print(
    "DEPS_OK",
    torch.__version__,
    "cuda=", torch.cuda.is_available(),
    torch.cuda.get_device_name(0) if torch.cuda.is_available() else "none",
    ultralytics.__version__,
    numpy.__version__,
    cv2.__version__,
    "raytune_disabled=True",
)
PY

log "=== STAGE 2: FETCH BASE WEIGHTS & REUSE EXPORTED PENN_FITNESS.ZIP ==="
tar -xzf "/gcs/${BUCKET}/code/repo-eval.tar.gz" -C "${WORK}/repo"
cp "${WORK}/train.py" "${WORK}/repo/ai-services/app/eval/finetune/train.py"
cp "/gcs/${BUCKET}/weights/yolov8n-pose.pt" "${WORK}/weights/yolov8n-pose.pt"
sha256sum "${WORK}/weights/yolov8n-pose.pt"
cp "${PREV_RUN}/dataset-manifest.json" "${WORK}/dataset-manifest.json"
cp "${PREV_RUN}/dataset-manifest.json" "${GCS_RUN}/dataset-manifest.json"
cp "/gcs/${BUCKET}/datasets/penn_fitness.zip" "${WORK}/penn_fitness.zip"
ls -lh "${WORK}/penn_fitness.zip"
cat "${WORK}/dataset-manifest.json"

log "=== STAGE 5: FINE-TUNE YOLOV8N-POSE (epochs=50, patience=10, batch=32, lr0=0.002, freeze=10) ==="
RUN_SUB="${WORK}/yolo_train/runs/train"
(
  while true; do
    sleep 300
    if [ -f "${RUN_SUB}/results.csv" ]; then
      cp "${RUN_SUB}/results.csv" "${GCS_RUN}/checkpoints/results.csv" 2>/dev/null || true
    fi
    if [ -f "${RUN_SUB}/args.yaml" ]; then
      cp "${RUN_SUB}/args.yaml" "${GCS_RUN}/checkpoints/args.yaml" 2>/dev/null || true
    fi
    if [ -f "${RUN_SUB}/weights/best.pt" ]; then
      cp "${RUN_SUB}/weights/best.pt" "${GCS_RUN}/checkpoints/best.pt" 2>/dev/null || true
    fi
    if [ -f "${RUN_SUB}/weights/last.pt" ]; then
      cp "${RUN_SUB}/weights/last.pt" "${GCS_RUN}/checkpoints/last.pt" 2>/dev/null || true
    fi
  done
) &
SYNC_PID=$!

T_TRAIN_START="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
T0="$(date +%s)"
python "${WORK}/train.py" \
  --data "${WORK}/penn_fitness.zip" \
  --model "${WORK}/weights/yolov8n-pose.pt" \
  --work-dir "${WORK}/yolo_train" \
  --output-dir "${WORK}/train_out" \
  --epochs 50 --patience 10 --imgsz 640 --batch 32 --lr0 0.002 --freeze 10 --seed 0
T_TRAIN_END="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
T1="$(date +%s)"
TRAIN_DUR="$((T1 - T0))"

cleanup
SYNC_PID=""
log "Training finished in ${TRAIN_DUR}s (${T_TRAIN_START} -> ${T_TRAIN_END})"

# Archive all final training artifacts to GCS immediately
cp -r "${WORK}/train_out/." "${GCS_RUN}/"
if [ -f "${RUN_SUB}/weights/last.pt" ]; then
  cp "${RUN_SUB}/weights/last.pt" "${GCS_RUN}/last.pt"
fi
if [ -f "${RUN_SUB}/args.yaml" ]; then
  cp "${RUN_SUB}/args.yaml" "${GCS_RUN}/args.yaml"
fi
echo "{\"started_at\":\"${T_TRAIN_START}\",\"finished_at\":\"${T_TRAIN_END}\",\"duration_s\":${TRAIN_DUR}}" > "${GCS_RUN}/timing.json"
cat "${WORK}/train_out/train-summary.json"

# Free temporary local copy of training zip/extracted dir inside container (GCS dataset zip untouched)
rm -rf "${WORK}/yolo_train/dataset" "${WORK}/yolo_train/penn_fitness.zip" "${WORK}/penn_fitness.zip"
df -h /tmp

log "=== STAGE 6A: DOWNLOAD & CONVERT PUBLIC EVAL DATASETS ==="
python - <<'PY'
import concurrent.futures, hashlib, json, time, urllib.request
from pathlib import Path

manifest = json.loads(Path("/tmp/work/repo/datasets/public/manifest.json").read_text(encoding="utf-8"))
raw_root = Path("/tmp/work/data/raw")
UA = {"User-Agent": "smart-workout-eval/1.0"}

def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(1024 * 1024):
            h.update(chunk)
    return h.hexdigest()

def download_range(url: str, dst: Path, start: int, end: int, idx: int) -> int:
    part = dst.with_suffix(dst.suffix + f".part{idx}")
    expected = end - start + 1
    for attempt in range(1, 10):
        try:
            have = part.stat().st_size if part.exists() else 0
            if have > expected:
                part.unlink()
                have = 0
            if have == expected:
                return expected
            req = urllib.request.Request(url, headers={**UA, "Range": f"bytes={start + have}-{end}"})
            with urllib.request.urlopen(req, timeout=90) as resp, part.open("ab") as out:
                while chunk := resp.read(256 * 1024):
                    out.write(chunk)
            if part.stat().st_size == expected:
                return expected
        except Exception as exc:
            print(f"  [{dst.name} part {idx} retry {attempt}/9] {exc}", flush=True)
            time.sleep(min(3 * attempt, 20))
    raise RuntimeError(f"Failed downloading part {idx} of {dst.name}")

for ds in manifest["datasets"]:
    if ds["id"] not in ("penn_action", "coco_val2017"):
        continue
    for f in ds.get("files") or []:
        dst = raw_root / ds["id"] / f["name"]
        dst.parent.mkdir(parents=True, exist_ok=True)
        total = f["bytes"]
        workers = 16 if ds["id"] == "penn_action" else 8
        t0 = time.time()
        print(f"START {dst.name} ({total/(1024*1024):.1f} MiB, workers={workers})", flush=True)
        chunk_sz = (total + workers - 1) // workers
        ranges = [(i * chunk_sz, min(total - 1, (i + 1) * chunk_sz - 1), i) for i in range(workers) if i * chunk_sz < total]
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
            futs = [ex.submit(download_range, f["url"], dst, s, e, i) for s, e, i in ranges]
            for fut in concurrent.futures.as_completed(futs):
                fut.result()
        with dst.open("wb") as out:
            for _, _, i in ranges:
                p = dst.with_suffix(dst.suffix + f".part{i}")
                with p.open("rb") as src:
                    while buf := src.read(4 * 1024 * 1024):
                        out.write(buf)
                p.unlink()
        got = sha256_file(dst)
        if got != f["sha256"]:
            raise RuntimeError(f"SHA256 mismatch for {dst.name}: {got} != {f['sha256']}")
        dt = max(time.time() - t0, 0.1)
        print(f"DONE {dst.name} in {dt:.1f}s ({total/dt/(1024*1024):.2f} MiB/s) sha256_ok", flush=True)
PY

cd "${WORK}/repo/ai-services"
python -m app.eval.pose_data verify --dataset penn_action
python -m app.eval.pose_data verify --dataset coco_val2017
python -m app.eval.pose_data extract --dataset coco_val2017
python -m app.eval.pose_data extract --dataset penn_action
python -m app.eval.pose_data convert-coco
python -m app.eval.pose_data convert-penn

log "=== STAGE 6B: E9 POST-TRAIN EVALUATION (PENN TEST stride=4 + COCO VAL2017) ==="
cp "${WORK}/train_out/best.pt" "${WORK}/weights/yolov8n-pose-ft.pt"
sha256sum "${WORK}/weights/yolov8n-pose-ft.pt"

python -m app.eval.pose_accuracy predict \
  --dataset penn_action --split test --fitness-only --stride 4 \
  --runner yolo --weights "${WORK}/weights/yolov8n-pose.pt" \
  --condition clean --protocol full_frame \
  --run-id e9-compare
python -m app.eval.pose_accuracy predict \
  --dataset coco_val2017 --split val \
  --runner yolo --weights "${WORK}/weights/yolov8n-pose.pt" \
  --condition clean --protocol gt_crop \
  --run-id e9-compare

python -m app.eval.pose_accuracy predict \
  --dataset penn_action --split test --fitness-only --stride 4 \
  --runner yolo --weights "${WORK}/weights/yolov8n-pose-ft.pt" \
  --condition clean --protocol full_frame \
  --run-id e9-compare
python -m app.eval.pose_accuracy predict \
  --dataset coco_val2017 --split val \
  --runner yolo --weights "${WORK}/weights/yolov8n-pose-ft.pt" \
  --condition clean --protocol gt_crop \
  --run-id e9-compare

log "=== STAGE 6C: SCORE & STATISTICAL COMPARE (bootstrap n=1000, seed=0) ==="
OUT_E9="${WORK}/eval_out/20261211-e9-finetune"
mkdir -p "${OUT_E9}"
python -m app.eval.pose_accuracy score \
  --run-id e9-compare \
  --out "${OUT_E9}" \
  --n-boot 1000 --seed 0

RUN_DIR="${AI_EVAL_PUBLIC_DATA_DIR}/runs/e9-compare"
ls -la "${RUN_DIR}"
for m in "pck_torso@0.2" "pck_bbox@0.2" "nme_torso"; do
  tag="${m//@/_}"
  python -m app.eval.pose_accuracy compare \
    --a "${RUN_DIR}/pred-yolov8n-pose-clean-full_frame.jsonl" \
    --b "${RUN_DIR}/pred-yolov8n-pose-ft-clean-full_frame.jsonl" \
    --metric "${m}" --seed 0 --n-boot 1000 \
    --out "${OUT_E9}/compare-penn-${tag}.json"
  python -m app.eval.pose_accuracy compare \
    --a "${RUN_DIR}/pred-yolov8n-pose-clean-gt_crop.jsonl" \
    --b "${RUN_DIR}/pred-yolov8n-pose-ft-clean-gt_crop.jsonl" \
    --metric "${m}" --seed 0 --n-boot 1000 \
    --out "${OUT_E9}/compare-coco-${tag}.json"
done

python -m app.eval.finetune manifest \
  --run-dir "${WORK}/train_out" \
  --provider vertex_ai \
  --region asia-southeast1 \
  --machine-type n1-standard-8 \
  --accelerator-type NVIDIA_TESLA_T4 \
  --accelerator-count 1 \
  --image-uri asia-docker.pkg.dev/vertex-ai/training/pytorch-gpu.2-4.py310:latest \
  --started-at "${T_TRAIN_START}" \
  --finished-at "${T_TRAIN_END}" \
  --duration-s "${TRAIN_DUR}"

python -m app.eval.finetune model-card \
  --summary "${WORK}/train_out/train-summary.json" \
  --before "${OUT_E9}/metrics-yolov8n-pose-clean-full_frame.json" \
  --before "${OUT_E9}/metrics-yolov8n-pose-clean-gt_crop.json" \
  --after "${OUT_E9}/metrics-yolov8n-pose-ft-clean-full_frame.json" \
  --after "${OUT_E9}/metrics-yolov8n-pose-ft-clean-gt_crop.json" \
  --manifest "${WORK}/train_out/run-manifest.json" \
  --out "${OUT_E9}/model-card.md"

cp "${WORK}/train_out/run-manifest.json" "${OUT_E9}/train-run-manifest.json"
cp "${WORK}/train_out/train-summary.json" "${OUT_E9}/train-summary.json"
cp "${WORK}/dataset-manifest.json" "${OUT_E9}/dataset-manifest.json"
for png in "${WORK}/train_out"/*.png; do
  [ -f "$png" ] && cp "$png" "${OUT_E9}/train-$(basename "$png")"
done
[ -f "${WORK}/train_out/results.csv" ] && cp "${WORK}/train_out/results.csv" "${OUT_E9}/train-results.csv"

mkdir -p "${GCS_RUN}/eval/20261211-e9-finetune" "${GCS_RUN}/predictions-e9-compare"
cp -r "${OUT_E9}/." "${GCS_RUN}/eval/20261211-e9-finetune/"
cp "${RUN_DIR}"/*.jsonl "${GCS_RUN}/predictions-e9-compare/"

log "=== STAGE 7: BONUS E9 NOISE ROBUSTNESS (stride=8 on key gym conditions) ==="
for cond in clean low_light motion_blur occlusion combined_gym; do
  python -m app.eval.pose_accuracy predict \
    --dataset penn_action --split test --fitness-only --stride 8 \
    --runner yolo --weights "${WORK}/weights/yolov8n-pose.pt" \
    --condition "${cond}" --protocol full_frame \
    --run-id e9-noise
  python -m app.eval.pose_accuracy predict \
    --dataset penn_action --split test --fitness-only --stride 8 \
    --runner yolo --weights "${WORK}/weights/yolov8n-pose-ft.pt" \
    --condition "${cond}" --protocol full_frame \
    --run-id e9-noise
done
OUT_NOISE="${WORK}/eval_out/20261211-e9-noise"
mkdir -p "${OUT_NOISE}"
python -m app.eval.pose_accuracy score \
  --run-id e9-noise \
  --out "${OUT_NOISE}" \
  --n-boot 1000 --seed 0
mkdir -p "${GCS_RUN}/eval/20261211-e9-noise"
cp -r "${OUT_NOISE}/." "${GCS_RUN}/eval/20261211-e9-noise/"

echo "DONE $(date -u '+%Y-%m-%dT%H:%M:%SZ')" > "${GCS_RUN}/_DONE.txt"
log "=== ALL E9 R2 STAGES COMPLETE ==="
