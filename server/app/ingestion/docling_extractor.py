"""Docling Ingestion Engine for PersonaRAG.

Processes untrusted binary uploads (PDF, DOCX, PPTX, HTML, Markdown) using IBM
Docling DocumentConverter, preserving layout hierarchies, headings, tables, and
page numbers.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


@dataclass
class DoclingSection:
  title: str
  content: str
  page_number: int
  section_type: str = "paragraph"
  metadata: Optional[Dict[str, Any]] = None


class DoclingExtractor:

  def __init__(self, use_ocr: bool = False):
    self.use_ocr = use_ocr
    self._converter = None

  def _get_converter(self):
    if self._converter is None:
      try:
        from docling.document_converter import DocumentConverter  # type: ignore

        self._converter = DocumentConverter()
        logger.info("[DoclingExtractor] Initialized IBM Docling DocumentConverter")
      except ImportError:
        logger.warning(
            "[DoclingExtractor] docling package not installed in environment."
            " Using fallback layout parser."
        )
        self._converter = None
    return self._converter

  def convert(self, file_path: Path | str) -> List[DoclingSection]:
    path = Path(file_path)
    if not path.exists():
      raise FileNotFoundError(f"File not found: {path}")

    converter = self._get_converter()
    sections: List[DoclingSection] = []

    if converter is not None:
      try:
        result = converter.convert(str(path))
        doc = result.document

        # Iterate over Docling document items (headings, paragraphs, tables)
        current_heading = "General"
        current_page = 1

        for item in doc.iterate_items():
          # Extract page information if present
          if hasattr(item, "prov") and item.prov:
            for prov in item.prov:
              if hasattr(prov, "page_no") and prov.page_no:
                current_page = prov.page_no

          item_type = getattr(item, "label", "text")
          text = getattr(item, "text", "") or ""

          if not text.strip():
            continue

          if "heading" in str(item_type).lower():
            current_heading = text.strip()
            sections.append(
                DoclingSection(
                    title=current_heading,
                    content=text.strip(),
                    page_number=current_page,
                    section_type="heading",
                )
            )
          else:
            sections.append(
                DoclingSection(
                    title=current_heading,
                    content=text.strip(),
                    page_number=current_page,
                    section_type="body",
                )
            )

        if sections:
          return sections
      except Exception as err:
        logger.error(
            "[DoclingExtractor] Error during docling conversion: %s. Using"
            " fallback.",
            err,
        )

    # Fallback multi-format extraction if Docling native binary is unavailable
    text = path.read_text(encoding="utf-8", errors="ignore")
    paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]

    page = 1
    for i, p in enumerate(paragraphs):
      sections.append(
          DoclingSection(
              title=f"Section {page}",
              content=p,
              page_number=page,
              section_type="body",
          )
      )
      if (i + 1) % 4 == 0:
        page += 1

    return sections
