> [!WARNING]
> **DRAFT — pending review.** This document is a starting scaffold. It must be reviewed by Digitalist's CAIO and reconciled with our internal policy on contributor guidelines, security disclosure, code of conduct, and changelog discipline before being treated as authoritative. Issues, omissions, and rewordings are expected. Do not cite this document as binding policy.

# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project aims to follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html)
once a stable release is cut.

## [Unreleased]

### Added

- Root and `formsurf/` `LICENSE` files (MIT, Digitalist Open Tech AB).
- Root `NOTICE` attributing Apache-2.0 portions of
  `livekit-service/src/tts-transforms.ts` and acknowledging LiveKit
  runtime SDK dependencies.
- DRAFT governance scaffolds: `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`
  (Contributor Covenant 2.1), `SECURITY.md`, and this `CHANGELOG.md`.
- DRAFT GitHub templates under `.github/`: `ISSUE_TEMPLATE/bug_report.yml`,
  `ISSUE_TEMPLATE/feature_request.yml`, `ISSUE_TEMPLATE/config.yml`,
  `PULL_REQUEST_TEMPLATE.md`, and `CODEOWNERS`.
- `docs/ARCHITECTURE.md` — system-wide architecture, service
  boundaries, data flows, RAG ingestion/retrieval, security
  boundaries, observability.
- `formsurf/docs/architecture.md` — Next.js application architecture
  (App Router, Effect services, forms domain, chat/RAG flow,
  component conventions).
- `docs/deploy/upsun.md` — dedicated Upsun deployment guide
  (consolidates the recipe previously embedded in the
  `livekit-service` README).

### Changed

- Rewrote `README.md`, `formsurf/README.md`, and
  `livekit-service/README.md` for external contributors: structured
  intros, status callouts, repository layout, quickstart, scripts
  tables, and cross-links to architecture / deployment docs. Removed
  Upsun-specific content from `livekit-service/README.md` in favour of
  `docs/deploy/upsun.md`. Added a third-party attributions section to
  `livekit-service/README.md` linking to the root `NOTICE`.
- Expanded `docs/ACCESSIBILITY.md` with screen-reader walkthroughs
  (VoiceOver, NVDA, JAWS), a keyboard navigation map, voice-mode
  accessibility rules, automated/manual testing notes, and an honest
  list of known gaps.
- Rebranded the monorepo to `formsurf` (from its prior internal
  working name) across `package.json` (root + both workspaces),
  `README.md`, `CLAUDE.md`, `.upsun/config.yaml`, and
  `docker-compose.yml`.
- Replaced LiveKit Inc. copyright in `livekit-service/LICENSE` with the
  project's own MIT license header.
- Aligned `package.json` keyword formatting across the root and
  workspaces; dropped empty `repository.url` fields that tripped
  packaging tooling.

### Removed

- Internal Swedish sprint tracker `AUDIT_FINDINGS.md` (remediated items
  no longer relevant to OSS readers).

### Fixed

- Developer-local path leak in
  `superpowers/comprehensive-live-test-suite` plan.
- Typo in `docs/PRD.md` ("cant" → "can't").
