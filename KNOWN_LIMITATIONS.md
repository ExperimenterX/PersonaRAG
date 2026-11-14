# Known Limitations & Boundary Constraints

1. **In-Process vs Remote Qdrant Store**:
   - The platform provides an in-process Qdrant vector store adapter with full tenant payload isolation enabled by default, while supporting seamless connection to self-hosted Qdrant instances (`http://qdrant:6333`).
2. **Document OCR for Scanned Images**:
   - The current parser normalizes text, PDF, Word, Markdown, HTML, and JSON. For scanned PDFs containing raster images without text layers, a dedicated OCR worker (Tesseract or Docling OCR pipeline) is recommended.
3. **Stripe Billing Integration**:
   - Usage tracking, plan quotas (Free, Developer, Business), and rate limits are fully implemented and enforced in the database. Live payment card collection is intentionally stubbed out pending merchant account authorization.
4. **Neo4j Knowledge Graph**:
   - The Knowledge Graph exploration module is feature-flagged as an experimental secondary retrieval module as specified in Section 8 of the requirements.
