#!/usr/bin/env bash
set -euo pipefail

BUCKET="smart-workout-ml-asia-southeast1-831135"
RUN_NAME="yolov8n-pose-penn-20261211"
GCS_RUN="/gcs/${BUCKET}/runs/${RUN_NAME}"
WORK="/tmp/work"
export AI_EVAL_PUBLIC_DATA_DIR="${WORK}/data"
export YOLO_AUTOINSTALL="false"
export PYTHONUNBUFFERED="1"

mkdir -p "${WORK}/repo" "${WORK}/data/raw" "${WORK}/weights" "${WORK}/yolo_train" "${WORK}/train_out" "${WORK}/eval_out"
mkdir -p "${GCS_RUN}"

log() { echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] $*"; }

log "=== STAGE 0: HARDWARE & PYTHON ==="
nvidia-smi
python --version
df -h /tmp

log "=== STAGE 1: INSTALL PINNED DEPS ==="
pip install --no-cache-dir \
  fastapi==0.115.0 pydantic==2.9.0 pydantic-settings==2.5.0 httpx==0.27.0 \
  numpy==1.26.4 Pillow==10.4.0 ultralytics==8.2.0 scipy==1.13.1 matplotlib==3.9.0
pip uninstall -y opencv-python || true
pip install --no-cache-dir --force-reinstall --no-deps opencv-python-headless==4.10.0.84
python -c "import torch, ultralytics, numpy, cv2, scipy, matplotlib; print('DEPS_OK', torch.__version__, 'cuda=', torch.cuda.is_available(), torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'none', ultralytics.__version__, numpy.__version__, cv2.__version__)"

log "=== STAGE 2: UNPACK REPO & DOWNLOAD PUBLIC DATASETS ==="
tar -xzf "/gcs/${BUCKET}/code/repo-eval.tar.gz" -C "${WORK}/repo"
cp "/gcs/${BUCKET}/weights/yolov8n-pose.pt" "${WORK}/weights/yolov8n-pose.pt"
sha256sum "${WORK}/weights/yolov8n-pose.pt"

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

log "=== STAGE 3: PREDICT PENN TRAIN (stride=2) FOR --align-lr ==="
python -m app.eval.pose_accuracy predict \
  --dataset penn_action --split train --fitness-only --stride 2 \
  --runner yolo --weights "${WORK}/weights/yolov8n-pose.pt" \
  --condition clean --protocol full_frame \
  --run-id e9-align-penn-train
ALIGN_JSONL="$(ls "${AI_EVAL_PUBLIC_DATA_DIR}/runs/e9-align-penn-train"/pred-*.jsonl | head -n 1)"
log "ALIGN_JSONL=${ALIGN_JSONL}"
mkdir -p "${GCS_RUN}/align-train"
cp "${ALIGN_JSONL}" "${GCS_RUN}/align-train/"

log "=== STAGE 4: EXPORT YOLO-POSE DATASET (fitness-only, stride=2, lr-aligned) ==="
python -m app.eval.finetune export-yolo \
  --data-dir "${AI_EVAL_PUBLIC_DATA_DIR}" \
  --fitness-only --stride 2 --val-frac 0.1 --seed 0 --zip \
  --align-lr "${ALIGN_JSONL}"
cp "${AI_EVAL_PUBLIC_DATA_DIR}/yolo/penn_fitness/dataset-manifest.json" "${GCS_RUN}/dataset-manifest.json"
mkdir -p "/gcs/${BUCKET}/datasets"
cp "${AI_EVAL_PUBLIC_DATA_DIR}/yolo/penn_fitness.zip" "/gcs/${BUCKET}/datasets/penn_fitness.zip"
log "Exported dataset manifest:"
cat "${AI_EVAL_PUBLIC_DATA_DIR}/yolo/penn_fitness/dataset-manifest.json"

log "=== STAGE 5: FINE-TUNE YOLOV8N-POSE (epochs=50, patience=10, batch=32, lr0=0.002, freeze=10) ==="
T_TRAIN_START="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
T0="$(date +%s)"
python "/gcs/${BUCKET}/code/train.py" \
  --data "${AI_EVAL_PUBLIC_DATA_DIR}/yolo/penn_fitness" \
  --model "${WORK}/weights/yolov8n-pose.pt" \
  --work-dir "${WORK}/yolo_train" \
  --output-dir "${WORK}/train_out" \
  --epochs 50 --patience 10 --imgsz 640 --batch 32 --lr0 0.002 --freeze 10 --seed 0
T_TRAIN_END="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
T1="$(date +%s)"
TRAIN_DUR="$((T1 - T0))"
log "Training finished in ${TRAIN_DUR}s (${T_TRAIN_START} -> ${T_TRAIN_END})"

# Archive all training artifacts to GCS immediately
cp -r "${WORK}/train_out/." "${GCS_RUN}/"
if [ -f "${WORK}/yolo_train/runs/train/weights/last.pt" ]; then
  cp "${WORK}/yolo_train/runs/train/weights/last.pt" "${GCS_RUN}/last.pt"
fi
if [ -f "${WORK}/yolo_train/runs/train/args.yaml" ]; then
  cp "${WORK}/yolo_train/runs/train/args.yaml" "${GCS_RUN}/args.yaml"
fi
echo "{\"started_at\":\"${T_TRAIN_START}\",\"finished_at\":\"${T_TRAIN_END}\",\"duration_s\":${TRAIN_DUR}}" > "${GCS_RUN}/timing.json"
cat "${WORK}/train_out/train-summary.json"

log "=== STAGE 6: E9 POST-TRAIN EVALUATION (PENN TEST stride=4 + COCO VAL2017) ==="
cp "${WORK}/train_out/best.pt" "${WORK}/weights/yolov8n-pose-ft.pt"
sha256sum "${WORK}/weights/yolov8n-pose-ft.pt"

# Base model predictions (exact E1 protocol: penn_action test fitness-only stride 4 = 11,987 frames + coco val2017 gt_crop = 2,390)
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

# Fine-tuned model predictions (identical protocol & GPU)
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

log "=== STAGE 6B: SCORE & STATISTICAL COMPARE (bootstrap n=1000, seed=0) ==="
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
  --machine-type n1-standard-4 \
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
cp "${AI_EVAL_PUBLIC_DATA_DIR}/yolo/penn_fitness/dataset-manifest.json" "${OUT_E9}/dataset-manifest.json"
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
log "=== ALL E9 STAGES COMPLETE ==="