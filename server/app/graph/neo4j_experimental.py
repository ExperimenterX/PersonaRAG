"""Experimental Neo4j graph storage module for cross-document entity & relationship exploration.

Every node and relationship is scoped by `(org_id, kb_id)` to enforce strict tenant
and knowledge base isolation. All Cypher statements are parameterized.
This module is intentionally experimental and not a full GraphRAG pipeline.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Dict, List, Optional

from server.app.core.config import get_settings
from server.app.ingestion.entity_extractor import (
    ExtractedEntity,
    ExtractedRelationship,
    extract_document_graph,
)


@dataclass(frozen=True)
class EntityEdge:
  source: str
  target: str
  relation: str
  weight: int
  doc_id: str
  kb_id: str


@dataclass(frozen=True)
class CrossDocEntity:
  name: str
  entity_type: str
  document_count: int
  documents: List[str]


class ExperimentalNeo4jGraph:
  def __init__(self, uri: str = "", user: str = "", password: str = "", enabled: bool = False):
    self.uri = uri
    self.user = user
    self.password = password
    self.enabled = enabled
    self._driver = None
    self._constraints_initialized = False

  @classmethod
  def from_settings(cls) -> "ExperimentalNeo4jGraph":
    s = get_settings()
    return cls(uri=s.neo4j_uri, user=s.neo4j_user, password=s.neo4j_password, enabled=s.neo4j_enabled)

  def is_configured(self) -> bool:
    return bool(self.uri and self.user and self.password)

  def _get_driver(self):
    if not self.enabled:
      raise RuntimeError("Experimental Neo4j module is disabled. Set NEO4J_ENABLED=true to enable.")
    if not self.is_configured():
      raise RuntimeError("Neo4j credentials are missing. Set NEO4J_URI, NEO4J_USER, and NEO4J_PASSWORD.")
    if self._driver is None:
      from neo4j import GraphDatabase  # type: ignore

      self._driver = GraphDatabase.driver(self.uri, auth=(self.user, self.password))
    if not self._constraints_initialized:
      self._ensure_constraints(self._driver)
      self._constraints_initialized = True
    return self._driver

  def _ensure_constraints(self, driver) -> None:
    try:
      with driver.session() as session:
        session.run(
            "CREATE INDEX entity_tenant_kb_name IF NOT EXISTS "
            "FOR (e:Entity) ON (e.org_id, e.kb_id, e.name)"
        )
        session.run(
            "CREATE INDEX doc_tenant_kb_id IF NOT EXISTS "
            "FOR (d:Document) ON (d.org_id, d.kb_id, d.doc_id)"
        )
    except Exception:
      # Do not block runtime if Neo4j user lacks index DDL permission
      pass

  def health_check(self) -> Dict[str, object]:
    if not self.enabled:
      return {
          "experimental": True,
          "enabled": False,
          "configured": self.is_configured(),
          "status": "disabled",
      }
    if not self.is_configured():
      return {
          "experimental": True,
          "enabled": True,
          "configured": False,
          "status": "unconfigured",
      }
    try:
      driver = self._get_driver()
      with driver.session() as session:
        session.run("RETURN 1 AS ok").single()
      return {
          "experimental": True,
          "enabled": True,
          "configured": True,
          "status": "up",
      }
    except Exception as err:
      return {
          "experimental": True,
          "enabled": True,
          "configured": True,
          "status": "error",
          "error": str(err)[:160],
      }

  def upsert_document_graph(
      self,
      org_id: str,
      kb_id: str,
      doc_id: str,
      filename: str,
      chunk_texts: List[str],
      entities: Optional[List[ExtractedEntity]] = None,
      relationships: Optional[List[ExtractedRelationship]] = None,
  ) -> Dict[str, int]:
    """Extract (or accept pre-extracted) entities and persist tenant- and KB-isolated links."""
    if not org_id or not kb_id or not doc_id:
      raise ValueError("org_id, kb_id, and doc_id are mandatory for Neo4j graph indexing")

    if entities is None or relationships is None:
      extracted_entities, extracted_rels = extract_document_graph(chunk_texts)
      entities = extracted_entities if entities is None else entities
      relationships = extracted_rels if relationships is None else relationships

    driver = self._get_driver()
    with driver.session() as session:
      session.run(
          "MERGE (d:Document {org_id: $org_id, kb_id: $kb_id, doc_id: $doc_id}) "
          "SET d.filename = $filename",
          org_id=org_id,
          kb_id=kb_id,
          doc_id=doc_id,
          filename=filename,
      )

      for ent in entities:
        session.run(
            "MERGE (e:Entity {org_id: $org_id, kb_id: $kb_id, name: $name}) "
            "SET e.entity_type = $entity_type "
            "WITH e "
            "MATCH (d:Document {org_id: $org_id, kb_id: $kb_id, doc_id: $doc_id}) "
            "MERGE (e)-[r:MENTIONED_IN]->(d) "
            "SET r.mentions = $mentions",
            org_id=org_id,
            kb_id=kb_id,
            doc_id=doc_id,
            name=ent.name,
            entity_type=ent.entity_type,
            mentions=ent.mentions,
        )

      for rel in relationships:
        session.run(
            "MATCH (a:Entity {org_id: $org_id, kb_id: $kb_id, name: $src}) "
            "MATCH (b:Entity {org_id: $org_id, kb_id: $kb_id, name: $tgt}) "
            "MERGE (a)-[r:CO_OCCURS_WITH {org_id: $org_id, kb_id: $kb_id, doc_id: $doc_id}]->(b) "
            "SET r.weight = $weight",
            org_id=org_id,
            kb_id=kb_id,
            doc_id=doc_id,
            src=rel.source,
            tgt=rel.target,
            weight=rel.weight,
        )

    return {"entities_indexed": len(entities), "relationships_indexed": len(relationships)}

  def find_related_entities(
      self,
      org_id: str,
      kb_id: str,
      entity_name: str,
      limit: int = 15,
  ) -> List[EntityEdge]:
    if not org_id or not kb_id:
      raise ValueError("org_id and kb_id are mandatory for tenant-isolated Neo4j lookup")
    driver = self._get_driver()
    edges: List[EntityEdge] = []
    with driver.session() as session:
      result = session.run(
          "MATCH (a:Entity {org_id: $org_id, kb_id: $kb_id})-[r:CO_OCCURS_WITH]-(b:Entity {org_id: $org_id, kb_id: $kb_id}) "
          "WHERE toLower(a.name) = toLower($name) "
          "RETURN a.name AS source, b.name AS target, type(r) AS relation, "
          "coalesce(r.weight, 1) AS weight, coalesce(r.doc_id, '') AS doc_id, r.kb_id AS kb_id "
          "ORDER BY weight DESC LIMIT $limit",
          org_id=org_id,
          kb_id=kb_id,
          name=entity_name,
          limit=max(1, min(limit, 50)),
      )
      for rec in result:
        edges.append(
            EntityEdge(
                source=str(rec["source"]),
                target=str(rec["target"]),
                relation=str(rec["relation"]),
                weight=int(rec["weight"]),
                doc_id=str(rec["doc_id"]),
                kb_id=str(rec["kb_id"]),
            )
        )
    return edges

  def get_cross_document_entities(
      self,
      org_id: str,
      kb_id: str,
      min_docs: int = 2,
      limit: int = 25,
  ) -> List[CrossDocEntity]:
    """Return entities mentioned across multiple documents within the same tenant + KB."""
    if not org_id or not kb_id:
      raise ValueError("org_id and kb_id are mandatory for tenant-isolated Neo4j lookup")
    driver = self._get_driver()
    items: List[CrossDocEntity] = []
    with driver.session() as session:
      result = session.run(
          "MATCH (e:Entity {org_id: $org_id, kb_id: $kb_id})-[:MENTIONED_IN]->(d:Document {org_id: $org_id, kb_id: $kb_id}) "
          "WITH e, collect(DISTINCT coalesce(d.filename, d.doc_id)) AS docs "
          "WHERE size(docs) >= $min_docs "
          "RETURN e.name AS name, coalesce(e.entity_type, 'concept') AS entity_type, "
          "size(docs) AS document_count, docs AS documents "
          "ORDER BY document_count DESC, name ASC LIMIT $limit",
          org_id=org_id,
          kb_id=kb_id,
          min_docs=max(1, min_docs),
          limit=max(1, min(limit, 100)),
      )
      for rec in result:
        items.append(
            CrossDocEntity(
                name=str(rec["name"]),
                entity_type=str(rec["entity_type"]),
                document_count=int(rec["document_count"]),
                documents=[str(d) for d in rec["documents"]],
            )
        )
    return items

  def get_document_entities(self, org_id: str, kb_id: str, doc_id: str) -> List[Dict[str, object]]:
    if not org_id or not kb_id or not doc_id:
      raise ValueError("org_id, kb_id, and doc_id are mandatory")
    driver = self._get_driver()
    with driver.session() as session:
      result = session.run(
          "MATCH (e:Entity {org_id: $org_id, kb_id: $kb_id})-[r:MENTIONED_IN]->(d:Document {org_id: $org_id, kb_id: $kb_id, doc_id: $doc_id}) "
          "RETURN e.name AS name, coalesce(e.entity_type, 'concept') AS entity_type, coalesce(r.mentions, 1) AS mentions "
          "ORDER BY mentions DESC, name ASC",
          org_id=org_id,
          kb_id=kb_id,
          doc_id=doc_id,
      )
      return [
          {"name": str(rec["name"]), "entity_type": str(rec["entity_type"]), "mentions": int(rec["mentions"])}
          for rec in result
      ]

  def delete_document_entities(self, org_id: str, kb_id: str, doc_id: str) -> int:
    """Remove a document's relationships and prune any orphaned entities for that tenant + KB."""
    if not org_id or not kb_id or not doc_id:
      raise ValueError("org_id, kb_id, and doc_id are mandatory")
    driver = self._get_driver()
    with driver.session() as session:
      session.run(
          "MATCH (:Entity {org_id: $org_id, kb_id: $kb_id})-[r:CO_OCCURS_WITH {org_id: $org_id, kb_id: $kb_id, doc_id: $doc_id}]-() "
          "DELETE r",
          org_id=org_id,
          kb_id=kb_id,
          doc_id=doc_id,
      )
      res = session.run(
          "MATCH (d:Document {org_id: $org_id, kb_id: $kb_id, doc_id: $doc_id}) "
          "WITH d, count(d) AS deleted_docs "
          "DETACH DELETE d "
          "RETURN deleted_docs",
          org_id=org_id,
          kb_id=kb_id,
          doc_id=doc_id,
      ).single()
      # Remove orphan entities no longer linked to any document in this tenant+KB
      session.run(
          "MATCH (e:Entity {org_id: $org_id, kb_id: $kb_id}) "
          "WHERE NOT (e)-[:MENTIONED_IN]->(:Document {org_id: $org_id, kb_id: $kb_id}) "
          "DETACH DELETE e",
          org_id=org_id,
          kb_id=kb_id,
      )
      return int(res["deleted_docs"]) if res else 0

  def get_graph_stats(self, org_id: str, kb_id: str) -> Dict[str, object]:
    if not org_id or not kb_id:
      raise ValueError("org_id and kb_id are mandatory")
    driver = self._get_driver()
    with driver.session() as session:
      rec = session.run(
          "OPTIONAL MATCH (d:Document {org_id: $org_id, kb_id: $kb_id}) "
          "WITH count(DISTINCT d) AS docs "
          "OPTIONAL MATCH (e:Entity {org_id: $org_id, kb_id: $kb_id}) "
          "WITH docs, count(DISTINCT e) AS entities "
          "OPTIONAL MATCH (:Entity {org_id: $org_id, kb_id: $kb_id})-[r:CO_OCCURS_WITH {org_id: $org_id, kb_id: $kb_id}]->() "
          "RETURN docs, entities, count(r) AS relationships",
          org_id=org_id,
          kb_id=kb_id,
      ).single()
      return {
          "experimental": True,
          "org_id": org_id,
          "kb_id": kb_id,
          "documents": int(rec["docs"]) if rec else 0,
          "entities": int(rec["entities"]) if rec else 0,
          "relationships": int(rec["relationships"]) if rec else 0,
      }

  def close(self) -> None:
    if self._driver is not None:
      self._driver.close()
      self._driver = None


def serialize_edges(edges: List[EntityEdge]) -> List[Dict[str, object]]:
  return [asdict(e) for e in edges]


def serialize_cross_doc(items: List[CrossDocEntity]) -> List[Dict[str, object]]:
  return [asdict(i) for i in items]
