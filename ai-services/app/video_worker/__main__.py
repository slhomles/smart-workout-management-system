"""Chạy worker video: `python -m app.video_worker [--worker-id <id>]`."""

import sys

from app.video_worker.cli import main

sys.exit(main())
