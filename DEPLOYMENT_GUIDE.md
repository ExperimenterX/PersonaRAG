# PersonaRAG Deployment & Operations Guide

## 1. Quick Start with Docker Compose

Ensure Docker (v24+) and Docker Compose (v2+) are installed.

```bash
# 1. Clone repository & configure environment variables
cp .env.example .env

# Edit .env and set GEMINI_API_KEY=your_key
# 2. Launch the complete platform stack
docker compose up -d

# 3. Check container health status
docker compose ps
```

The services will be available at:
- **Web Dashboard & Embeddable Widget**: `http://localhost:3000`
- **FastAPI Backend & OpenAPI Docs**: `http://localhost:8000/docs`
- **Qdrant Vector Dashboard**: `http://localhost:6333/dashboard`
- **MinIO Storage Console**: `http://localhost:9001`

---

## 2. Production Hardening & Reverse Proxy (Nginx)

Example Nginx configuration with SSL termination and WebSocket/SSE support:

```nginx
server {
    listen 80;
    server_name api.personarag.yourdomain.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name api.personarag.yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/api.personarag.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.personarag.yourdomain.com/privkey.pem;

    client_max_body_size 15M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /api/v1/ {
        proxy_pass http://127.0.0.1:3000/api/v1/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 60s;
    }
}
```

---

## 3. Database Backup & Disaster Recovery

### PostgreSQL Backup
```bash
docker exec -t personarag-postgres pg_dump -U personarag personarag_db | gzip > backup_$(date +%Y%m%d_%H%M%S).sql.gz
```

### PostgreSQL Restore
```bash
gunzip < backup_20261027_120000.sql.gz | docker exec -i personarag-postgres psql -U personarag -d personarag_db
```

### Qdrant Vector Snapshots
```bash
curl -X POST "http://localhost:6333/collections/personarag_chunks/snapshots"
```
Snapshots are written directly to the persistent Docker volume `qdrant_data`.
