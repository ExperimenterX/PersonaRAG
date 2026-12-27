"""Deterministic entity and co-occurrence relationship extractor for Neo4j graph indexing.

Extracts technologies, acronyms, and capitalized named entities from document chunks
without requiring an LLM call, preserving chunk-level co-occurrence weights.
"""

from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass
from typing import Dict, List, Set, Tuple

KNOWN_TECHNOLOGIES: Dict[str, str] = {
    "python": "Python",
    "fastapi": "FastAPI",
    "vue.js": "Vue.js",
    "vuejs": "Vue.js",
    "next.js": "Next.js",
    "react": "React",
    "typescript": "TypeScript",
    "javascript": "JavaScript",
    "golang": "Golang",
    "mysql": "MySQL",
    "redis": "Redis",
    "faiss": "FAISS",
    "pinecone": "Pinecone",
    "neo4j": "Neo4j",
    "bm25": "BM25",
    "docling": "Docling",
    "openai": "OpenAI",
    "gpt-4.1": "OpenAI GPT-4.1",
    "docker": "Docker",
    "kubernetes": "Kubernetes",
    "aws": "AWS",
    "azure": "Azure",
    "gcp": "GCP",
    "oauth": "OAuth",
    "google oauth": "Google OAuth",
    "langchain": "LangChain",
    "llamaindex": "LlamaIndex",
    "grpc": "gRPC",
    "sqlalchemy": "SQLAlchemy",
    "bge-reranker-base": "BGE Reranker",
    "e5-base-v2": "E5 Embeddings",
}

KNOWN_ACRONYMS: Set[str] = {
    "RAG", "LLM", "NLP", "API", "REST", "SQL", "JSON", "YAML", "HTML",
    "PDF", "DOCX", "RBAC", "MRR", "CI/CD", "JWT", "TLS", "HTTPS",
}

STOP_PROPER_NOUNS: Set[str] = {
    "The", "This", "That", "These", "Those", "When", "Where", "What", "Which",
    "With", "From", "Into", "About", "After", "Before", "Because", "However",
    "Section", "Page", "Table", "Figure", "Chapter", "Note", "Example",
}

_PROPER_NOUN_RE = re.compile(r"\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b")
_ACRONYM_RE = re.compile(r"\b([A-Z][A-Z0-9/]{1,7})\b")


@dataclass(frozen=True)
class ExtractedEntity:
  name: str
  entity_type: str  # "technology" | "acronym" | "concept"
  mentions: int = 1


@dataclass(frozen=True)
class ExtractedRelationship:
  source: str
  target: str
  relation: str  # "CO_OCCURS_WITH"
  weight: int


def extract_entities_from_text(text: str) -> List[ExtractedEntity]:
  """Extract deduplicated technologies, acronyms, and proper-noun concepts from text."""
  if not text or not text.strip():
    return []

  lower = text.lower()
  counts: Counter[Tuple[str, str]] = Counter()

  for needle, canonical in KNOWN_TECHNOLOGIES.items():
    occurrences = len(re.findall(r"(?<![a-z0-9])" + re.escape(needle) + r"(?![a-z0-9])", lower))
    if occurrences > 0:
      counts[(canonical, "technology")] += occurrences

  for match in _ACRONYM_RE.findall(text):
    if match in KNOWN_ACRONYMS:
      counts[(match, "acronym")] += 1

  for match in _PROPER_NOUN_RE.findall(text):
    if match in STOP_PROPER_NOUNS or len(match) < 3:
      continue
    if match.lower() in KNOWN_TECHNOLOGIES:
      continue
    # Skip single common sentence-start words unless repeated
    if " " not in match and text.count(match) < 2:
      continue
    counts[(match, "concept")] += 1

  # Prefer technology/acronym labels over duplicate concept matches
  seen_lower: Set[str] = set()
  results: List[ExtractedEntity] = []
  for (name, etype), mentions in sorted(
      counts.items(),
      key=lambda item: (0 if item[0][1] == "technology" else 1 if item[0][1] == "acronym" else 2, -item[1]),
  ):
    key = name.lower()
    if key in seen_lower:
      continue
    seen_lower.add(key)
    results.append(ExtractedEntity(name=name, entity_type=etype, mentions=mentions))

  return results[:40]


def extract_document_graph(texts: List[str]) -> Tuple[List[ExtractedEntity], List[ExtractedRelationship]]:
  """Aggregate entities across document chunks and derive weighted CO_OCCURS_WITH edges."""
  entity_totals: Dict[str, ExtractedEntity] = {}
  edge_weights: Counter[Tuple[str, str]] = Counter()

  for chunk_text in texts:
    chunk_entities = extract_entities_from_text(chunk_text)
    for ent in chunk_entities:
      existing = entity_totals.get(ent.name)
      if existing:
        entity_totals[ent.name] = ExtractedEntity(
            name=ent.name,
            entity_type=existing.entity_type,
            mentions=existing.mentions + ent.mentions,
        )
      else:
        entity_totals[ent.name] = ent

    names = sorted({e.name for e in chunk_entities})
    for i, src in enumerate(names):
      for tgt in names[i + 1 :]:
        edge_weights[(src, tgt)] += 1

  entities = sorted(entity_totals.values(), key=lambda e: (-e.mentions, e.name))
  relationships = [
      ExtractedRelationship(source=src, target=tgt, relation="CO_OCCURS_WITH", weight=weight)
      for (src, tgt), weight in sorted(edge_weights.items(), key=lambda item: (-item[1], item[0]))
  ]
  return entities, relationships[:120]
