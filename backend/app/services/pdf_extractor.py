from pathlib import Path
from typing import Any, Dict, List

import pymupdf as fitz  # PyMuPDF (canonical import; avoids deprecated fitz warning)
from PIL import Image


def extract_document_pages(file_path: Path, mime_type: str) -> List[Dict[str, Any]]:
    """
    Extracts page-by-page text from PDFs using PyMuPDF (fitz), preserving exact page numbers.
    For images, returns a single-page metadata stub (multimodal extraction handled by Gemini when configured).
    """
    is_pdf = mime_type == "application/pdf" or file_path.suffix.lower() == ".pdf"
    if is_pdf:
        pages: List[Dict[str, Any]] = []
        with fitz.open(str(file_path)) as pdf:
            for idx, page in enumerate(pdf, start=1):
                text = page.get_text("text") or ""
                cleaned = "\n".join(line.rstrip() for line in text.splitlines()).strip()
                pages.append(
                    {
                        "page_number": idx,
                        "text": cleaned,
                        "char_count": len(cleaned),
                        "extraction_method": "pymupdf" if cleaned else "pymupdf_empty_scanned",
                    }
                )
        if not pages:
            pages.append(
                {
                    "page_number": 1,
                    "text": "",
                    "char_count": 0,
                    "extraction_method": "pymupdf_no_pages",
                }
            )
        return pages

    # Image report (PNG/JPEG/WebP)
    width = 0
    height = 0
    try:
        with Image.open(str(file_path)) as img:
            width, height = img.size
    except Exception:
        pass

    return [
        {
            "page_number": 1,
            "text": "",
            "char_count": 0,
            "extraction_method": f"image_file ({width}x{height})",
        }
    ]
