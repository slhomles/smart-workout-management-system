"""Chạy CLI đánh giá đếm rep và bắt lỗi form: `python -m app.eval.rep_form <lệnh>`."""

import sys

from app.eval.rep_form.cli import main

sys.exit(main())
