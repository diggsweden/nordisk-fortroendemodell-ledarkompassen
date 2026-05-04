> [!WARNING]
> **DRAFT — pending review.** This document is a starting scaffold. It must be reviewed by Digitalist's CAIO and reconciled with our internal policy on contributor guidelines, security disclosure, code of conduct, and changelog discipline before being treated as authoritative. Issues, omissions, and rewordings are expected. Do not cite this document as binding policy.

# Contributing to FormSurf

Welcome, and thank you for your interest in FormSurf. FormSurf is a
monorepo containing two workspaces:

- `formsurf/` — the Next.js web application (chat UI, forms, RAG ingest).
- `livekit-service/` — the LiveKit voice agent (Node.js).

This guide covers how to get a working local environment, the conventions
the project uses, and the basic checks we expect before you push.

## Prerequisites

- **Node.js** 24 or later
- **pnpm** 10 or later
- **Docker** (for the local Postgres / Valkey / ChromaDB / Tika stack)

## Setup

The full setup flow lives in the root [`README.md`](./README.md); the
short version is:

```bash
git clone <repo-url>
cd <repo-directory>
pnpm install:all
cp formsurf/.env.example formsurf/.env.local
cp livekit-service/.env.example livekit-service/.env.local
docker compose up -d
pnpm -C formsurf ingest
pnpm dev
```

Refer to the README for environment variable details, model selection,
and troubleshooting; this file intentionally avoids duplicating that.

## Branches and commit messages

- Work on short-lived feature branches off `main`. Rebase or merge `main`
  into your branch as needed; keep the branch focused on a single change.
- Use [Conventional Commits](https://www.conventionalcommits.org/) for
  commit messages — the existing history follows this style. Examples:
  - `feat: add transcript download to chat header`
  - `fix(voice): handle missing STT endpoint env var`
  - `chore(deps): bump effect to 3.x`
  - `docs: clarify ingest steps in README`

## Checks before you push

Run these from the repo root:

```bash
pnpm lint
pnpm typecheck
pnpm -C formsurf test
pnpm -C livekit-service test
```

The Husky pre-commit hook runs `lint-staged`, which lints changed files
only — typecheck and tests are NOT part of the hook, so run them yourself
before pushing.

## License compatibility

FormSurf ships under the MIT License (see [`LICENSE`](./LICENSE)). New
runtime dependencies must be available under a license on the allow-list
in [`docs/LICENSE-EXCEPTIONS.md`](./docs/LICENSE-EXCEPTIONS.md). Before
adding a dependency, run:

```bash
pnpm licenses list
```

and confirm the license is on the allow-list. Edge cases and known
exceptions are tracked in
[`docs/LICENSE-EXCEPTIONS.md`](./docs/LICENSE-EXCEPTIONS.md).

## Reporting issues and opening pull requests

- Bug reports and feature requests use the templates in
  [`.github/ISSUE_TEMPLATE/`](./.github/ISSUE_TEMPLATE/).
- Pull requests follow [`.github/PULL_REQUEST_TEMPLATE.md`](./.github/PULL_REQUEST_TEMPLATE.md).
  Please fill in the summary, testing, and checklist sections.
- For security-sensitive issues, follow [`SECURITY.md`](./SECURITY.md)
  rather than opening a public issue.

## Sign-off / DCO

DCO-style sign-off (`git commit -s`) is encouraged but not yet enforced;
the project's CLA / DCO stance is pending CAIO review.

## Closing note

This document is provisional. If anything is unclear or you think
something is missing, please open an issue or raise it in your PR — we'd
rather hear about it than have you guess.
