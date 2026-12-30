import base64
import io
import logging
from typing import Optional, List, Tuple
from PIL import Image

from backend.app.core.config import settings
from backend.app.schemas.webhook import IncomingMediaInfo
from backend.app.services.media_processing.ocr_service import OCRService
from backend.app.integrations.storage.base import StorageProvider
from backend.app.integrations.storage.factory import get_storage_provider

logger = logging.getLogger(__name__)

MAX_RENDER_PAGES = 3
MIN_DIGITAL_TEXT_CHARS = 100
MAX_TEXT_EXTRACT_CHARS = 50000
MAX_RENDER_PIXELS = 12_000_000  # an A4 page at scale 2 is about 2 million


def render_scale(width: float, height: float) -> float:
    """Scale 2 for legibility, less for a page declared so large that rendering it would exhaust memory."""
    return min(2.0, (MAX_RENDER_PIXELS / max(width * height, 1)) ** 0.5)


class MediaProcessingResult:
    def __init__(
        self,
        file_url: str,
        storage_path: str,
        extracted_text: Optional[str] = None,
        rendered_images: Optional[List[str]] = None,
        is_scanned: bool = False,
        vision_needed: bool = True,
        ocr_confidence: Optional[float] = None,
        text_source: Optional[str] = None,
    ):
        self.vision_needed = vision_needed
        self.ocr_confidence = ocr_confidence
        self.text_source = text_source
        self.file_url = file_url
        self.storage_path = storage_path
        self.extracted_text = extracted_text
        self.rendered_images = rendered_images or []
        self.is_scanned = is_scanned

    def __iter__(self):
        """Allows unpacking: file_url, storage_path, extracted_text = result"""
        return iter((self.file_url, self.storage_path, self.extracted_text))


class MediaService:
    def __init__(self, storage_provider: Optional[StorageProvider] = None, ocr_service: Optional[OCRService] = None):
        self.storage_provider = storage_provider or get_storage_provider()
        self.ocr = ocr_service or OCRService()

    async def process_incoming_media(
        self,
        media_info: IncomingMediaInfo,
    ) -> MediaProcessingResult:
        """
        Processes incoming media:
        1. Decodes base64 content safely.
        2. If PDF, extracts embedded digital text first.
        3. If scanned PDF (minimal or missing embedded text), renders pages to JPEG images
           for vision analysis (handwriting, math, diagrams).
        4. Preserves and persists the original unaltered file in storage.
        Returns: MediaProcessingResult
        """
        try:
            file_bytes = base64.b64decode(media_info.dataBase64)
        except Exception as e:
            logger.error(f"Failed to decode media base64: {str(e)}")
            raise ValueError(f"Invalid base64 media payload: {str(e)}")

        file_name = media_info.fileName or ("document.pdf" if "pdf" in media_info.mimeType else "attachment.jpg")
        mime_type = media_info.mimeType

        extracted_text: Optional[str] = None
        rendered_images: List[str] = []
        is_scanned = False

        is_pdf = "pdf" in mime_type.lower() or file_name.lower().endswith(".pdf")
        is_image = mime_type.lower().startswith("image/")
        vision_needed = True
        ocr_confidence: Optional[float] = None
        text_source: Optional[str] = None
        rendered_bytes: List[bytes] = []

        if is_pdf:
            # Loaded on the first PDF, not at start-up.
            from pypdf import PdfReader
            from pypdf.errors import PdfReadError
            import pypdfium2 as pdfium

            # 1. Extract embedded digital text
            try:
                reader = PdfReader(io.BytesIO(file_bytes))
                pages_text = []
                for idx, page in enumerate(reader.pages[:10]):  # Inspect up to first 10 pages
                    try:
                        p_txt = page.extract_text()
                        if p_txt:
                            pages_text.append(f"--- Page {idx + 1} ---\n{p_txt.strip()}")
                    except Exception as pe:
                        logger.warning(f"Error extracting text from PDF page {idx + 1}: {pe}")

                if pages_text:
                    full_text = "\n\n".join(pages_text)
                    extracted_text = full_text[:MAX_TEXT_EXTRACT_CHARS]
            except (PdfReadError, Exception) as e:
                logger.warning(f"Malformed or encrypted PDF encountered: {str(e)}")

            # 2. Check if scanned or image-based PDF
            has_sufficient_text = bool(extracted_text and len(extracted_text.strip()) >= MIN_DIGITAL_TEXT_CHARS)
            if has_sufficient_text:
                text_source = "pdf_text"
                vision_needed = not settings.PREFER_TEXT_OVER_VISION

            if not has_sufficient_text:
                is_scanned = True
                logger.info(f"PDF '{file_name}' appears scanned or image-based; rendering pages to images for vision extraction.")
                try:
                    pdf_doc = pdfium.PdfDocument(io.BytesIO(file_bytes))
                    num_pages = min(len(pdf_doc), MAX_RENDER_PAGES)
                    for page_idx in range(num_pages):
                        page = pdf_doc[page_idx]
                        # Render at scale 2.0 (approx 144 DPI) for clear legibility of equations and handwriting
                        pil_img = page.render(scale=render_scale(*page.get_size())).to_pil()
                        img_buf = io.BytesIO()
                        pil_img.save(img_buf, format="JPEG", quality=85)
                        rendered_bytes.append(img_buf.getvalue())
                        b64_str = base64.b64encode(img_buf.getvalue()).decode("ascii")
                        rendered_images.append(b64_str)
                except Exception as re:
                    logger.error(f"Failed to render PDF pages with pypdfium2: {str(re)}")

        # 2b. Local OCR: use Tesseract for scanned PDFs and photos; only fall back to a
        # vision model when the text is unreliable (handwriting, diagrams, poor photos).
        ocr_inputs = rendered_bytes if (is_pdf and is_scanned) else ([file_bytes] if is_image else [])
        if ocr_inputs:
            ocr = await self.ocr.read_images(ocr_inputs)
            if ocr is not None:
                ocr_confidence = ocr.confidence
                if ocr.is_reliable(self.ocr.min_confidence, self.ocr.min_chars):
                    extracted_text = ocr.text[:MAX_TEXT_EXTRACT_CHARS]
                    text_source = "ocr"
                    vision_needed = not settings.PREFER_TEXT_OVER_VISION
                    logger.info("OCR read '%s' at %.0f%% confidence; vision %s", file_name, ocr.confidence, "skipped" if not vision_needed else "kept")
                else:
                    logger.info("OCR confidence %.0f%% too low for '%s'; using vision", ocr.confidence, file_name)

        # 3. Preserve original file to storage provider
        file_url, storage_path = await self.storage_provider.save_file(
            file_bytes=file_bytes,
            file_name=file_name,
            mime_type=mime_type,
        )

        return MediaProcessingResult(
            file_url=file_url,
            storage_path=storage_path,
            extracted_text=extracted_text,
            rendered_images=rendered_images,
            is_scanned=is_scanned,
            vision_needed=vision_needed,
            ocr_confidence=ocr_confidence,
            text_source=text_source,
        )
