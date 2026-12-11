"""Các lớp ngoại lệ dùng chung cho package `app.eval.pose_data` (spec ai-pose-eval-data §2.2)."""

from typing import NoReturn


class EvalContractError(ValueError):
    """Dữ liệu không đúng contract; `path` chỉ vị trí lỗi (vd `joints[0][2]`, `split`)."""

    def __init__(self, message: str, *, path: str) -> None:
        super().__init__(f'dữ liệu sai contract tại "{path}": {message}')
        self.path = path
        self.reason = message


class EvalConfigError(ValueError):
    """Cấu hình sai (thiếu thư mục dữ liệu, thư mục nằm trong repo, dataset id hoặc layout lạ)."""


class EvalDependencyError(RuntimeError):
    """Thiếu thư viện tuỳ chọn; cần cài thêm `requirements-ml.txt`."""


class ArchiveSecurityError(ValueError):
    """Archive chứa phần tử nguy hiểm (đường dẫn tuyệt đối, `..`, symlink, hardlink, thiết bị, FIFO)."""


def fail(path: str, reason: str) -> NoReturn:
    """Ném `EvalContractError` gắn đúng `path` của trường sai."""
    raise EvalContractError(reason, path=path)
