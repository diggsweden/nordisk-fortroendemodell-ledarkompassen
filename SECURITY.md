> [!WARNING]
> **DRAFT — pending review.** This document is a starting scaffold. It must be reviewed by Digitalist's CAIO and reconciled with our internal policy on contributor guidelines, security disclosure, code of conduct, and changelog discipline before being treated as authoritative. Issues, omissions, and rewordings are expected. Do not cite this document as binding policy.

# Security Policy

## Reporting a vulnerability

Please report security issues privately. **Do not open a public GitHub
issue for vulnerabilities.**

- **Preferred:** email `TBD-set-by-CAIO@example.com`. This address is a
  placeholder pending CAIO confirmation; once finalized it will be the
  primary intake channel.
- **Fallback:** open a private
  [GitHub Security Advisory](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
  on the repository.

When reporting, please include:

- A description of the issue and its potential impact.
- Reproduction steps or a minimal proof-of-concept where possible.
- The affected workspace (`formsurf/`, `livekit-service/`, or both) and
  commit SHA / version, if known.

## Supported versions

| Version | Status      | Security fixes      |
| ------- | ----------- | ------------------- |
| 0.x.x   | Pre-release | Yes (provisional)   |

The project has not yet cut a stable release; pre-1.0 versions are
treated as best-effort and the support window above is provisional.

## Response SLA

The following targets are **provisional** and may change after CAIO
review:

- **Triage acknowledgement:** within 7 days of receiving a report.
- **Fix or mitigation:** within 30 days of triage for confirmed issues.

If we cannot meet these targets for a specific report, we will
communicate the revised timeline to the reporter.

## Scope

In scope:

- The `formsurf/` Next.js application and its API routes.
- The `livekit-service/` voice agent.
- Build/CI configuration and Docker compose definitions in this repo.

Out of scope:

- Vulnerabilities in upstream dependencies (please report those to the
  respective upstream projects). We will track and update affected
  dependencies once upstream patches are available.
- Issues in services or infrastructure operated by Digitalist that are
  not part of this repository.
