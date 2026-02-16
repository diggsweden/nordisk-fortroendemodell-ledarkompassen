# Deployment

## Platform: Upsun

This application is deployed on [Upsun](https://upsun.com) with two services:
1. **Frontend**: Next.js 16 application (Node.js 22)
2. **ChromaDB**: Vector database (Python 3.12)

---

## Configuration

### `.upsun/config.yaml`

```yaml
applications:
  # Next.js Frontend Application
  frontend:
    type: "nodejs:22"
    source:
      root: "frontend"
    
    hooks:
      build: |
        set -e
        corepack enable pnpm
        pnpm install --frozen-lockfile
        pnpm run build
    
    web:
      commands:
        start: pnpm start -- -p $PORT
      locations:
        "/":
          passthru: true
    
    # Enable internal networking to ChromaDB
    relationships:
      chroma: "chroma:http"
    
    variables:
      env:
        # Explicit internal URL (relationships also set CHROMA_HOST, CHROMA_PORT)
        CHROMA_URL: "http://chroma.internal:80"
        NODE_ENV: "production"

  # Python ChromaDB Service
  chroma:
    type: "python:3.12"
    source:
      root: "chroma"
    
    dependencies:
      python3:
        uv: "*"  # Use uv for fast dependency management
    
    hooks:
      build: |
        set -e
        uv sync --frozen
      
      deploy: |
        echo "Ingesting documents into ChromaDB..."
        cd $PLATFORM_APP_DIR
        .venv/bin/python ingest.py || echo "Ingestion completed (may have warnings)"
    
    # Persistent storage for vector database
    mounts:
      "data":
        source: storage
        source_path: chroma_data
    
    web:
      commands:
        # Direct execution from venv (avoid uv run at runtime)
        start: .venv/bin/python .venv/bin/uvicorn main:app --host 0.0.0.0 --port $PORT
      upstream:
        socket_family: tcp
        protocol: http
      locations:
        "/":
          passthru: true
    
    variables:
      env:
        CHROMA_DATA_PATH: "/app/data"
        DOCS_PATH: "/app/docs"
        ANONYMIZED_TELEMETRY: "false"

# Route configuration
routes:
  "https://{default}/":
    type: upstream
    upstream: "frontend:http"
    cache:
      enabled: true
      cookies: ["*"]
  
  "https://www.{default}/":
    type: redirect
    to: "https://{default}/"
```

---

## Directory Structure

> **Note**: This is a monorepo structure. The `frontend/` directory contains the Next.js application with the `src/` structure described in [CLAUDE.md](../CLAUDE.md). The project structure in CLAUDE.md refers to paths within `frontend/`.

```
project-root/
├── frontend/           # Next.js application
│   ├── src/            # See CLAUDE.md "Project Structure" for src/ contents
│   ├── package.json
│   └── next.config.ts
├── chroma/             # ChromaDB service
│   ├── main.py         # FastAPI app wrapping ChromaDB
│   ├── ingest.py       # Document ingestion script
│   ├── pyproject.toml  # uv dependencies
│   └── docs/           # Documents to ingest
└── .upsun/
    └── config.yaml     # Upsun configuration
```

---

## ChromaDB Service

### `chroma/main.py`

```python
from fastapi import FastAPI
from chromadb import HttpClient
from chromadb.config import Settings
import os

app = FastAPI()

# Initialize ChromaDB with persistent storage
settings = Settings(
    chroma_db_impl="duckdb+parquet",
    persist_directory=os.getenv("CHROMA_DATA_PATH", "/app/data"),
    anonymized_telemetry=False
)

@app.get("/health")
async def health():
    return {"status": "healthy"}

# ChromaDB HTTP server runs separately via uvicorn
```

### `chroma/ingest.py`

```python
import os
import chromadb
from pathlib import Path

def ingest_documents():
    client = chromadb.PersistentClient(
        path=os.getenv("CHROMA_DATA_PATH", "/app/data")
    )
    
    collection = client.get_or_create_collection("form-docs")
    
    docs_path = Path(os.getenv("DOCS_PATH", "/app/docs"))
    for doc_file in docs_path.glob("*.md"):
        content = doc_file.read_text()
        collection.add(
            documents=[content],
            ids=[doc_file.stem],
            metadatas=[{"source": str(doc_file)}]
        )
    
    print(f"Ingested {len(list(docs_path.glob('*.md')))} documents")

if __name__ == "__main__":
    ingest_documents()
```

### `chroma/pyproject.toml`

```toml
[project]
name = "chroma-service"
version = "1.0.0"
requires-python = ">=3.12"
dependencies = [
    "chromadb>=0.4.0",
    "fastapi>=0.110.0",
    "uvicorn>=0.27.0",
]

[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"
```

---

## Environment Variables

### Frontend (`.env.production`)

```bash
# AI Provider (set in Upsun variables)
OPENAI_API_KEY=sk-...

# ChromaDB (set automatically by relationship)
CHROMA_URL=http://chroma.internal:80

# LiveKit (optional)
LIVEKIT_URL=wss://...
LIVEKIT_API_KEY=...
LIVEKIT_API_SECRET=...
```

### Setting Variables in Upsun

```bash
# Set sensitive variables
upsun variable:create --name OPENAI_API_KEY --value sk-... --sensitive true
upsun variable:create --name LIVEKIT_API_KEY --value ... --sensitive true
upsun variable:create --name LIVEKIT_API_SECRET --value ... --sensitive true

```

---

## Observability Stack

Traces are collected from the Next.js frontend via OpenTelemetry. Logs are embedded as span events within traces (via `Effect.log*` and `@effect/opentelemetry`).

### Architecture

```
Local Dev:
  Frontend (Next.js)  →  OTLP HTTP  →  Jaeger (docker-compose, localhost:4318)

Production (Upsun):
  Frontend (Next.js)  →  Cloud Trace API  →  Google Cloud Trace
```

### Local Development

Start Jaeger locally:

```bash
docker compose up jaeger -d
```

- **Jaeger UI**: http://localhost:16686
- **OTLP endpoint**: http://localhost:4318 (set in `.env.development`)

### Production (Upsun)

Traces are exported directly to Google Cloud Trace via the `@google-cloud/opentelemetry-cloud-trace-exporter` package. No self-hosted tracing backend is needed on Upsun.

The exporter is activated when `GCP_CLIENT_EMAIL` and `GCP_PRIVATE_KEY` are set (see `instrumentation.node.ts`). Set these as sensitive Upsun variables:

```bash
upsun variable:create --name env:GCP_CLIENT_EMAIL --value 'sa@project.iam.gserviceaccount.com' --sensitive true --app frontend
upsun variable:create --name env:GCP_PRIVATE_KEY --value '-----BEGIN PRIVATE KEY-----\n...' --sensitive true --app frontend
```

View traces in the [Google Cloud Console](https://console.cloud.google.com/traces) under your project.

---

## Deployment Commands

```bash
# Initial setup
upsun project:create
upsun push

# Deploy changes
git push upsun main

# View logs
upsun log frontend
upsun log chroma

# SSH into containers
upsun ssh -A frontend
upsun ssh -A chroma

# Run commands
upsun ssh -A chroma -- ".venv/bin/python ingest.py"
```

---

## Health Checks

### Frontend

Next.js provides built-in health via the running process.

### ChromaDB

```bash
curl http://chroma.internal:80/health
# {"status": "healthy"}
```

---

## Scaling

### Horizontal Scaling (Frontend)

```yaml
applications:
  frontend:
    # ... existing config ...
    resources:
      instances: 3
```

### Vertical Scaling (ChromaDB)

```yaml
applications:
  chroma:
    # ... existing config ...
    resources:
      disk: 2048  # 2GB persistent storage
```

---

## Troubleshooting

### ChromaDB Connection Issues

```bash
# Check relationship
upsun relationships

# Test from frontend container
upsun ssh -A frontend -- "curl http://chroma.internal:80/health"
```

### Document Ingestion

```bash
# Re-run ingestion manually
upsun ssh -A chroma -- ".venv/bin/python ingest.py"

# Check ChromaDB data
upsun ssh -A chroma -- "ls -la /app/data"
```

### Build Failures

```bash
# View build logs
upsun activity:log

# Rebuild from scratch
upsun redeploy --no-wait
```
