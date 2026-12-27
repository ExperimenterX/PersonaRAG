"""Docling Ingestion Engine for PersonaRAG.

Processes PDF, DOCX, PPTX, HTML, Markdown, and TXT uploads using IBM Docling
DocumentConverter, preserving layout hierarchies, headings, tables, and page numbers.
Falls back cleanly to pypdf / python-docx / plain-text extraction if Docling
native models are unavailable in the local runtime.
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
            "[DoclingExtractor] docling package not installed; using pypdf/docx/text fallback."
        )
        self._converter = None
    return self._converter

  def _extract_pdf_fallback(self, path: Path) -> List[DoclingSection]:
    from pypdf import PdfReader  # type: ignore

    reader = PdfReader(str(path))
    sections: List[DoclingSection] = []
    for page_idx, page in enumerate(reader.pages, start=1):
      text = (page.extract_text() or "").strip()
      if text:
        sections.append(
            DoclingSection(
                title=f"Page {page_idx}",
                content=text,
                page_number=page_idx,
                section_type="body",
            )
        )
    return sections

  def _extract_docx_fallback(self, path: Path) -> List[DoclingSection]:
    import docx  # type: ignore

    doc = docx.Document(str(path))
    sections: List[DoclingSection] = []
    current_heading = "General"
    buffer: List[str] = []
    page = 1

    for para in doc.paragraphs:
      text = para.text.strip()
      if not text:
        continue
      style_name = (para.style.name if para.style else "") or ""
      if "heading" in style_name.lower():
        if buffer:
          sections.append(DoclingSection(title=current_heading, content="\n".join(buffer), page_number=page))
          buffer = []
          if len(sections) % 3 == 0:
            page += 1
        current_heading = text
      else:
        buffer.append(text)

    if buffer:
      sections.append(DoclingSection(title=current_heading, content="\n".join(buffer), page_number=page))
    return sections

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
        current_heading = "General"
        current_page = 1

        for item, _level in doc.iterate_items():
          if hasattr(item, "prov") and item.prov:
            for prov in item.prov:
              if hasattr(prov, "page_no") and prov.page_no:
                current_page = int(prov.page_no)

          item_type = str(getattr(item, "label", "text")).lower()
          text = (getattr(item, "text", "") or "").strip()
          if not text:
            continue

          if "heading" in item_type or "title" in item_type:
            current_heading = text
            sections.append(
                DoclingSection(
                    title=current_heading,
                    content=text,
                    page_number=current_page,
                    section_type="heading",
                )
            )
          else:
            sections.append(
                DoclingSection(
                    title=current_heading,
                    content=text,
                    page_number=current_page,
                    section_type="body",
                )
            )

        if sections:
          return sections
      except Exception as err:
        logger.error("[DoclingExtractor] Docling conversion error: %s. Falling back.", err)

    suffix = path.suffix.lower()
    if suffix == ".pdf":
      try:
        pdf_sections = self._extract_pdf_fallback(path)
        if pdf_sections:
          return pdf_sections
      except Exception:
        pass
    elif suffix == ".docx":
      try:
        docx_sections = self._extract_docx_fallback(path)
        if docx_sections:
          return docx_sections
      except Exception:
        pass

    text = path.read_text(encoding="utf-8", errors="ignore")
    if suffix in (".md", ".markdown"):
      current_heading = "Introduction"
      buf: List[str] = []
      page = 1
      for line in text.splitlines():
        if line.startswith("#"):
          if buf:
            sections.append(DoclingSection(title=current_heading, content="\n".join(buf).strip(), page_number=page))
            buf = []
            page = max(1, (len(sections) // 3) + 1)
          current_heading = line.lstrip("#").strip() or current_heading
        else:
          buf.append(line)
      if buf and "\n".join(buf).strip():
        sections.append(DoclingSection(title=current_heading, content="\n".join(buf).strip(), page_number=page))
      if sections:
        return sections

    paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
    page = 1
    for i, p in enumerate(paragraphs):
      sections.append(DoclingSection(title=f"Section {page}", content=p, page_number=page, section_type="body"))
      if (i + 1) % 4 == 0:
        page += 1
    return sections
