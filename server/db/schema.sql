-- PersonaRAG MySQL 8.0 Schema
-- Stores users, knowledge bases, assistants, documents, chunks, API keys, and usage events.

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  oauth_provider VARCHAR(32) NOT NULL DEFAULT 'google',
  oauth_subject VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS knowledge_bases (
  id VARCHAR(64) PRIMARY KEY,
  owner_user_id VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  embedding_model VARCHAR(128) NOT NULL DEFAULT 'intfloat/e5-base-v2',
  vector_provider ENUM('faiss', 'pinecone') NOT NULL DEFAULT 'faiss',
  cloud_sync_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_kb_user FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS assistants (
  id VARCHAR(64) PRIMARY KEY,
  owner_user_id VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  system_instructions TEXT NOT NULL,
  model VARCHAR(64) NOT NULL DEFAULT 'gpt-4.1',
  temperature DECIMAL(3,2) NOT NULL DEFAULT 0.20,
  dense_weight DECIMAL(3,2) NOT NULL DEFAULT 0.60,
  candidate_k INT NOT NULL DEFAULT 21,
  rerank_top_k INT NOT NULL DEFAULT 5,
  public_access BOOLEAN NOT NULL DEFAULT FALSE,
  public_token VARCHAR(128) UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_assistant_user FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS assistant_knowledge_bases (
  assistant_id VARCHAR(64) NOT NULL,
  kb_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (assistant_id, kb_id),
  CONSTRAINT fk_akb_assistant FOREIGN KEY (assistant_id) REFERENCES assistants(id) ON DELETE CASCADE,
  CONSTRAINT fk_akb_kb FOREIGN KEY (kb_id) REFERENCES knowledge_bases(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS documents (
  id VARCHAR(64) PRIMARY KEY,
  kb_id VARCHAR(64) NOT NULL,
  owner_user_id VARCHAR(64) NOT NULL,
  filename VARCHAR(255) NOT NULL,
  file_type VARCHAR(32) NOT NULL,
  content_hash CHAR(64) NOT NULL,
  status ENUM('uploaded', 'processing', 'ready', 'failed') NOT NULL DEFAULT 'uploaded',
  chunk_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_doc_kb FOREIGN KEY (kb_id) REFERENCES knowledge_bases(id) ON DELETE CASCADE,
  CONSTRAINT fk_doc_user FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS chunks (
  id VARCHAR(96) PRIMARY KEY,
  doc_id VARCHAR(64) NOT NULL,
  kb_id VARCHAR(64) NOT NULL,
  owner_user_id VARCHAR(64) NOT NULL,
  chunk_index INT NOT NULL,
  section VARCHAR(255),
  page_number INT,
  token_count INT NOT NULL,
  content MEDIUMTEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_chunks_kb_owner (kb_id, owner_user_id),
  CONSTRAINT fk_chunk_doc FOREIGN KEY (doc_id) REFERENCES documents(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS api_keys (
  id VARCHAR(64) PRIMARY KEY,
  owner_user_id VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  key_prefix VARCHAR(24) NOT NULL,
  key_hash CHAR(64) NOT NULL UNIQUE,
  scopes_json JSON NOT NULL,
  rate_limit_rpm INT NOT NULL DEFAULT 10,
  status ENUM('active', 'revoked') NOT NULL DEFAULT 'active',
  last_used_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_apikey_user FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS usage_records (
  id VARCHAR(64) PRIMARY KEY,
  owner_user_id VARCHAR(64) NOT NULL,
  assistant_id VARCHAR(64),
  kb_id VARCHAR(64),
  api_key_id VARCHAR(64),
  model VARCHAR(64) NOT NULL,
  tokens_in INT NOT NULL DEFAULT 0,
  tokens_out INT NOT NULL DEFAULT 0,
  chunks_retrieved INT NOT NULL DEFAULT 0,
  latency_ms INT NOT NULL DEFAULT 0,
  status_code INT NOT NULL DEFAULT 200,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_usage_owner_time (owner_user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
