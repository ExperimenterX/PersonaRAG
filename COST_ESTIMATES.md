# PersonaRAG Infrastructure Cost & Resource Sizing Estimates

## 1. Local / Self-Hosted Hardware Recommendations

| Component | Minimum Recommended (MVP) | Production Recommended (Scale) |
|-----------|---------------------------|--------------------------------|
| **CPU** | 4 vCPU (x86_64 or ARM64) | 8 vCPU |
| **RAM** | 8 GB RAM | 16 GB - 32 GB RAM |
| **Disk** | 40 GB NVMe SSD | 150 GB+ NVMe SSD |
| **Network** | 100 Mbps | 1 Gbps |

*Note: Free-tier micro VMs (e.g., 1GB RAM) are insufficient to concurrently run PostgreSQL, Redis, Qdrant, Celery workers, and the web server.*

---

## 2. Cloud Hosting Cost Estimates (Monthly)

### Low-Cost VPS (Hetzner / DigitalOcean / Linode)
- **4 vCPU, 8 GB RAM, 160 GB SSD**: ~$18 - $24 / month
- **Object Storage (100 GB S3/MinIO/Wasabi)**: ~$1 - $5 / month
- **Total Infrastructure**: **~$20 - $30 / month**

### Managed Cloud (AWS / GCP / Azure)
- **Container Service (AWS ECS Fargate or GCP Cloud Run)**: ~$30 / month
- **Managed PostgreSQL (RDS db.t4g.small)**: ~$35 / month
- **Managed Redis (ElastiCache / Memorystore)**: ~$20 / month
- **Qdrant Cloud (Managed Dedicated)**: ~$25 - $45 / month
- **Total Managed Cloud**: **~$110 - $140 / month**

---

## 3. LLM API Consumption Costs

- **Gemini 2.5 Flash**: ~$0.075 per 1M input tokens, ~$0.30 per 1M output tokens.
  - 10,000 queries @ 800 input tokens + 150 output tokens = ~$0.60 - $1.05 / month.
- **OpenAI GPT-4o-mini**: ~$0.15 per 1M input tokens, ~$0.60 per 1M output tokens.
  - 10,000 queries = ~$1.50 - $2.10 / month.

Overall gross margin on a $29/month "Developer" plan: **> 85%**.
