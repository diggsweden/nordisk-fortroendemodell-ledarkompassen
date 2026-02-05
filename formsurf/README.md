# FormSurf

AI-assisted forms framework with real-time guidance, voice interactions, and intelligent dynamic analysis.

## Prerequisites

- Node.js 20+
- [pnpm](https://pnpm.io/) (v10+)
- Docker (optional, for ChromaDB and Valkey)

## Installation

1. Clone the repository and navigate to the project:

```bash
cd formsurf
```

2. Install dependencies:

```bash
pnpm install
```

3. Set up environment variables:

```bash
cp .env.example .env.local
```

Edit `.env.local` and configure at minimum:
- `AI_PROVIDER` - Choose `mistral` or `openai`
- `MISTRAL_API_KEY` or `OPENAI_API_KEY` - Your AI provider API key

4. (Optional) Start external services:

```bash
# ChromaDB for RAG knowledge base
pnpm chroma:up

# Valkey for persistent storage (via parent docker-compose)
docker compose -f ../docker-compose.yml up valkey -d
```

## Development

Start the development server:

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Testing

Run unit tests:

```bash
pnpm test           # Run tests in watch mode
pnpm test:run       # Run tests once
pnpm test:watch     # Explicit watch mode
```

Run tests with coverage:

```bash
pnpm test:coverage
```

Open the interactive test UI:

```bash
pnpm test:ui
```

## Other Commands

```bash
pnpm build          # Build for production
pnpm start          # Start production server
pnpm lint           # Run linter (Biome)
pnpm typecheck      # Run TypeScript type checking
pnpm ingest         # Ingest knowledge base documents
```

## Documentation

- [docs/PRD.md](docs/PRD.md) - Product requirements
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) - Technical architecture
- [docs/STACK.md](docs/STACK.md) - Tech stack details
- [docs/CONVENTIONS.md](docs/CONVENTIONS.md) - Code style guide
