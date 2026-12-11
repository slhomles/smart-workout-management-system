"""Chạy CLI đánh giá độ chính xác khớp và sai số góc: `python -m app.eval.pose_accuracy <lệnh>`."""

import sys

from app.eval.pose_accuracy.cli import main

sys.exit(main())
