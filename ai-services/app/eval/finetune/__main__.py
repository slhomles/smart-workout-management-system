"""Chạy CLI fine-tune YOLOv8-Pose: `python -m app.eval.finetune <lệnh>`."""

import sys

from app.eval.finetune.cli import main

sys.exit(main())
