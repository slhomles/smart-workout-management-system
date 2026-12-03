"""Unit test cho kiểm tra định dạng ảnh thiết bị (MPO, WebP và các biến thể MIME từ điện thoại/trình duyệt)."""

from __future__ import annotations

import io

import pytest
from fastapi import UploadFile
from PIL import Image
from starlette.datastructures import Headers

from app.core.exceptions import DataValidationError
from app.services import equipment_scan_service


def _image_bytes(image_format: str) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (40, 30), (120, 140, 160)).save(buf, format=image_format)
    return buf.getvalue()


@pytest.mark.asyncio
async def test_read_valid_image_accepts_mpo_camera_jpeg(monkeypatch: pytest.MonkeyPatch) -> None:
    """Ảnh JPEG từ iPhone/Android (Pillow báo format MPO) phải đi qua bước kiểm tra backend."""
    raw = _image_bytes("JPEG")
    real_open = Image.open

    def open_as_mpo(fp: io.BytesIO) -> Image.Image:
        img = real_open(fp)
        img.format = "MPO"
        return img

    monkeypatch.setattr(equipment_scan_service.Image, "open", open_as_mpo)
    upload = UploadFile(file=io.BytesIO(raw), filename="phone.jpg", headers=Headers({"content-type": "image/jpeg"}))

    data, content_type = await equipment_scan_service._read_valid_image(upload)

    assert data == raw
    assert content_type == "image/jpeg"


@pytest.mark.asyncio
async def test_read_valid_image_accepts_webp() -> None:
    raw = _image_bytes("WEBP")
    upload = UploadFile(file=io.BytesIO(raw), filename="machine.webp", headers=Headers({"content-type": "image/webp"}))

    data, content_type = await equipment_scan_service._read_valid_image(upload)

    assert data == raw
    assert content_type == "image/webp"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("raw_format", "client_content_type", "expected_mime"),
    [
        ("JPEG", "image/jpg", "image/jpeg"),
        ("JPEG", "IMAGE/JPEG; charset=utf-8", "image/jpeg"),
        ("JPEG", "application/octet-stream", "image/jpeg"),
        ("PNG", "", "image/png"),
        ("WEBP", "application/octet-stream", "image/webp"),
    ],
)
async def test_read_valid_image_normalizes_mobile_content_types(
    raw_format: str, client_content_type: str, expected_mime: str
) -> None:
    raw = _image_bytes(raw_format)
    headers = Headers({"content-type": client_content_type}) if client_content_type else Headers()
    upload = UploadFile(file=io.BytesIO(raw), filename="photo", headers=headers)

    data, content_type = await equipment_scan_service._read_valid_image(upload)

    assert data == raw
    assert content_type == expected_mime


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("payload", "client_content_type"),
    [
        (_image_bytes("GIF"), "image/jpeg"),
        (_image_bytes("GIF"), "image/gif"),
        (b"", "image/jpeg"),
        (b"not-an-image", "application/octet-stream"),
    ],
)
async def test_read_valid_image_rejects_invalid_payloads(payload: bytes, client_content_type: str) -> None:
    upload = UploadFile(file=io.BytesIO(payload), filename="bad.bin", headers=Headers({"content-type": client_content_type}))

    with pytest.raises(DataValidationError) as exc_info:
        await equipment_scan_service._read_valid_image(upload)

    assert exc_info.value.details[0].field == "image"
