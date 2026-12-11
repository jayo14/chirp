import base64
import io

import pytest
from PIL import Image

from backend.app.integrations.storage.local import LocalStorageProvider
from backend.app.schemas.webhook import IncomingMediaInfo
from backend.app.services.media_processing.media_service import MediaService
from backend.app.services.media_processing.ocr_service import OCRResult, OCRService, parse_tsv, prepare_image

HEADER = "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext"


def tsv(rows):
    lines = [HEADER]
    for block, line, word, conf, text in rows:
        lines.append(f"5\t1\t{block}\t1\t{line}\t{word}\t0\t0\t10\t10\t{conf}\t{text}")
    lines.append("4\t1\t1\t1\t1\t0\t0\t0\t10\t10\t-1\t")  # structural row ignored
    return "\n".join(lines)


def test_parse_tsv_builds_lines_and_confidence():
    out = parse_tsv(tsv([(1, 1, 1, 96, "CSC"), (1, 1, 2, 94, "301"), (1, 2, 1, 90, "Submit"), (1, 2, 2, -1, "noise")]))
    assert out.text == "CSC 301\nSubmit"
    assert out.confidence == pytest.approx(93.3, abs=0.1) and out.word_count == 3
    assert parse_tsv("").word_count == 0 and parse_tsv("garbage").text == ""


def test_reliability_thresholds():
    assert OCRResult("x" * 60, 85.0, 10).is_reliable(70, 40)
    assert not OCRResult("x" * 60, 40.0, 10).is_reliable(70, 40)  # handwriting-like
    assert not OCRResult("short", 95.0, 1).is_reliable(70, 40)


def test_prepare_image_scales_small_images():
    img = Image.new("RGB", (300, 200), "white")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    out = Image.open(io.BytesIO(prepare_image(buf.getvalue())))
    assert out.mode == "L" and max(out.size) >= 1200


class FakeOCR:
    def __init__(self, result):
        self.result = result
        self.min_confidence = 70.0
        self.min_chars = 40
        self.calls = 0

    async def read_images(self, images):
        self.calls += 1
        return self.result


def _jpeg_b64():
    buf = io.BytesIO()
    Image.new("RGB", (50, 50), "white").save(buf, format="JPEG")
    return base64.b64encode(buf.getvalue()).decode()


def _media():
    return IncomingMediaInfo(mimeType="image/jpeg", fileName="sheet.jpg", dataBase64=_jpeg_b64(), fileSize=100)


@pytest.mark.asyncio
async def test_reliable_ocr_replaces_vision(tmp_path):
    text = "CSC 301 Assignment: implement a stack. Submit by Friday 5pm."
    service = MediaService(LocalStorageProvider(str(tmp_path)), FakeOCR(OCRResult(text, 92.0, 11)))
    result = await service.process_incoming_media(_media())
    assert result.extracted_text == text and result.text_source == "ocr"
    assert result.vision_needed is False and result.ocr_confidence == 92.0


@pytest.mark.asyncio
async def test_low_confidence_ocr_keeps_vision(tmp_path):
    service = MediaService(LocalStorageProvider(str(tmp_path)), FakeOCR(OCRResult("x" * 80, 35.0, 12)))
    result = await service.process_incoming_media(_media())
    assert result.vision_needed is True and result.extracted_text is None and result.ocr_confidence == 35.0


@pytest.mark.asyncio
async def test_missing_tesseract_keeps_old_behaviour(tmp_path):
    service = MediaService(LocalStorageProvider(str(tmp_path)), FakeOCR(None))
    result = await service.process_incoming_media(_media())
    assert result.vision_needed is True and result.ocr_confidence is None


@pytest.mark.asyncio
async def test_ocr_service_unavailable_without_binary():
    assert await OCRService(binary="definitely-not-installed").read_image(b"x") is None
