"""Local OCR via the Tesseract CLI, so clean printed text never costs AI tokens.

Handwriting, diagrams and low-quality photos produce low confidence; those fall
through to a vision model. If Tesseract is not installed the service reports
itself unavailable and the pipeline behaves exactly as before.
"""
import asyncio
import io
import logging
import shutil
from dataclasses import dataclass
from typing import Optional

from PIL import Image, ImageOps

from backend.app.core.config import settings

logger = logging.getLogger(__name__)

MAX_SIDE = 3000
MIN_SIDE = 1200
MAX_INPUT_PIXELS = 40_000_000  # a small file can declare a huge picture that fills memory when decoded


@dataclass
class OCRResult:
    text: str
    confidence: float  # mean word confidence, 0-100
    word_count: int

    def is_reliable(self, min_confidence: float, min_chars: int) -> bool:
        return self.confidence >= min_confidence and len(self.text.strip()) >= min_chars


def parse_tsv(tsv: str) -> OCRResult:
    """Build text and mean confidence from `tesseract ... tsv` output."""
    lines = tsv.splitlines()
    if not lines:
        return OCRResult("", 0.0, 0)
    header = lines[0].split("\t")
    try:
        idx = {name: header.index(name) for name in ("level", "block_num", "par_num", "line_num", "conf", "text")}
    except ValueError:
        return OCRResult("", 0.0, 0)
    words: list[str] = []
    confs: list[float] = []
    out_lines: list[str] = []
    current_key = None
    current: list[str] = []
    for raw in lines[1:]:
        cols = raw.split("\t")
        if len(cols) <= idx["text"] or cols[idx["level"]] != "5":
            continue
        text = cols[idx["text"]].strip()
        try:
            conf = float(cols[idx["conf"]])
        except ValueError:
            continue
        if not text or conf < 0:
            continue
        key = (cols[idx["block_num"]], cols[idx["par_num"]], cols[idx["line_num"]])
        if key != current_key and current:
            out_lines.append(" ".join(current))
            current = []
        current_key = key
        current.append(text)
        words.append(text)
        confs.append(conf)
    if current:
        out_lines.append(" ".join(current))
    mean = sum(confs) / len(confs) if confs else 0.0
    return OCRResult("\n".join(out_lines), round(mean, 1), len(words))


def prepare_image(image_bytes: bytes) -> bytes:
    """Grayscale, normalise contrast and scale to a size Tesseract reads well."""
    with Image.open(io.BytesIO(image_bytes)) as img:
        if img.width * img.height > MAX_INPUT_PIXELS:
            raise ValueError("Image is too large to read")
        img = ImageOps.exif_transpose(img)
        img = ImageOps.autocontrast(img.convert("L"))
        longest = max(img.size)
        if longest < MIN_SIDE:
            factor = MIN_SIDE / longest
            img = img.resize((round(img.width * factor), round(img.height * factor)), Image.LANCZOS)
        elif longest > MAX_SIDE:
            factor = MAX_SIDE / longest
            img = img.resize((round(img.width * factor), round(img.height * factor)), Image.LANCZOS)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return buf.getvalue()


class OCRService:
    def __init__(
        self,
        binary: Optional[str] = None,
        languages: Optional[str] = None,
        min_confidence: Optional[float] = None,
        min_chars: Optional[int] = None,
        timeout: float = 45.0,
    ):
        self.binary = binary or settings.OCR_BINARY
        self.languages = languages or settings.OCR_LANGUAGES
        self.min_confidence = settings.OCR_MIN_CONFIDENCE if min_confidence is None else min_confidence
        self.min_chars = settings.OCR_MIN_CHARS if min_chars is None else min_chars
        self.timeout = timeout

    @property
    def enabled(self) -> bool:
        return bool(settings.OCR_ENABLED) and shutil.which(self.binary) is not None

    async def _run_tesseract(self, png: bytes) -> str:
        proc = await asyncio.create_subprocess_exec(
            self.binary, "stdin", "stdout", "-l", self.languages, "--psm", "3", "tsv",
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
        )
        try:
            out, _ = await asyncio.wait_for(proc.communicate(png), timeout=self.timeout)
        except asyncio.TimeoutError:
            proc.kill()
            await proc.wait()
            raise
        if proc.returncode != 0:
            raise RuntimeError(f"tesseract exited with {proc.returncode}")
        return out.decode("utf-8", errors="replace")

    async def read_image(self, image_bytes: bytes) -> Optional[OCRResult]:
        """OCR one image. Returns None when OCR is unavailable or fails."""
        if not self.enabled:
            return None
        try:
            png = await asyncio.to_thread(prepare_image, image_bytes)
            return parse_tsv(await self._run_tesseract(png))
        except Exception as exc:
            logger.warning("OCR failed (%s); falling back to vision", type(exc).__name__)
            return None

    async def read_images(self, images: list[bytes]) -> Optional[OCRResult]:
        """OCR several pages; confidence is word-weighted across pages."""
        results = [await self.read_image(i) for i in images]
        if not results or any(r is None for r in results):
            return None
        total_words = sum(r.word_count for r in results)
        if total_words == 0:
            return OCRResult("", 0.0, 0)
        text = "\n\n".join(f"--- Page {n} ---\n{r.text}" for n, r in enumerate(results, 1) if r.text.strip())
        confidence = sum(r.confidence * r.word_count for r in results) / total_words
        return OCRResult(text, round(confidence, 1), total_words)
