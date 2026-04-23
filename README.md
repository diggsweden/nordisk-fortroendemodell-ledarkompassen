# The Human-Centric Compass

An AI-assisted self-assessment tool for leaders working on human-centric digital transformation, developed as part of the [Nordic DigiGov Lab](https://www.digg.se/en/management-and-coordination/nordic-digigov-lab/human-centric-governance) initiative.

## About

**The Human-Centric Compass** (Det menneskesentrerte kompasset) helps public sector leaders evaluate how well their organisation puts human needs at the centre of digital services. It is built on the [Human Centric Governance (HCG)](https://www.digg.se/en/management-and-coordination/nordic-digigov-lab/human-centric-governance) framework developed within the Nordic DigiGov Lab — a collaboration between Nordic government agencies including [DIGG](https://www.digg.se/en) (Sweden) and [Digdir](https://www.digdir.no/digdir/about-us/912) (Norway).

The assessment covers **9 governance dimensions** with **22 scored questions** derived from the Nordic Council's recommendations on human-centric digitalisation and the [OECD Recommendations on Human-Centred Administrative Services](https://legalinstruments.oecd.org/en/instruments/OECD-LEGAL-0503).

### The 9 HCG Dimensions

1. Put human needs and everyday life at the centre
2. Communicate clearly
3. Give people a seamless experience
4. Ask once and re-use
5. Be efficient and predictable
6. Ensure inclusiveness — leave no one behind
7. Be ready to transform — for future needs
8. Think ahead and work proactively
9. Safeguard privacy and transparency

## How It Works

1. **Context** — The leader describes their project, target audience, and role
2. **Self-assessment** — 22 questions across the 9 HCG dimensions (Likert scales, extent scales, yes/no)
3. **AI guidance** — A conversational AI assistant helps interpret questions and offers contextual support, powered by a knowledge base of HCG framework documents
4. **Analysis report** — AI-generated structured analysis with practice levels, strengths, gaps, risk dimensions, and actionable recommendations
5. **PDF export** — Downloadable report for sharing and follow-up discussion

The outcome is a starting point for further reflection, dialogue, and improvement — not a final verdict.

## Languages

- English
- Norwegian (Bokmål)

## Tech Stack

Built with [formsurf](formsurf/), an AI-assisted forms framework:

| Category | Technology |
| --- | --- |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind 4, shadcn/ui |
| AI | Vercel AI SDK v6, Mistral, ChromaDB (RAG), LiveKit (voice) |
| Forms | Zod v4 + React Hook Form |
| PDF | @react-pdf/renderer |
| i18n | next-intl |
| Error Handling | Effect |
| Testing | Vitest, Playwright |

## Getting Started

### Prerequisites

- Node.js 22+
- [pnpm](https://pnpm.io/)
- Docker (for ChromaDB)

### Development

```bash
pnpm install

# Start ChromaDB for the knowledge base
pnpm --filter formsurf chroma:up

# Ingest HCG knowledge documents
pnpm --filter formsurf ingest

# Start the dev server
pnpm dev
```

### Environment Variables

Copy `.env.example` to `.env.local` and configure the required API keys (LLM provider, LiveKit, etc.).

## Project Structure

```
formsurf/                        # Next.js application
  src/
    forms/
      hcg-self-assessment/       # HCG form definition
        schema.ts                # Zod schema (22 questions + 3 context fields)
        form.ts                  # AI configuration and system prompts
        report-schema.ts         # Analysis report schema
        report-component.tsx     # Report UI
        report-pdf.tsx           # PDF report template
        knowledge/               # RAG knowledge base documents
        messages/                # Form-specific translations (en, no)
    app/
      api/chat/                  # AI chat endpoint
      api/results/               # Analysis and PDF generation
      [locale]/                  # i18n routes (en, no)
    components/                  # UI components
    messages/                    # Global translations
docs/                            # Architecture and requirements documentation
```

## Documentation

| Document | Description |
|----------|-------------|
| [docs/PRD.md](docs/PRD.md) | Product requirements |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Technical architecture |
| [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md) | Accessibility requirements (WCAG 2.1 AA) |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Deployment guide |

## License

MIT
