# License Exceptions

> Source of truth: [CLAUDE.md](../CLAUDE.md) section "Licensing"

---

## Overview

This project uses permissive open-source licenses for commercial compatibility. Any exceptions must be documented here and approved before use.

---

## Allowed Licenses

These licenses are approved for use without exception:

| License | Status | Notes |
|---------|--------|-------|
| MIT | Allowed | Preferred |
| Apache 2.0 | Allowed | Patent grant included |
| BSD-3-Clause | Allowed | |
| BSD-2-Clause | Allowed | |
| ISC | Allowed | Equivalent to MIT |
| Unlicense | Allowed | Public domain |
| CC0-1.0 | Allowed | Public domain |

---

## Prohibited Licenses

These licenses are NOT allowed in runtime code. The GPL rows
are allowed as unmodified devDependencies (see below). AGPL is copyleft
too, but its §13 triggers on network use rather than distribution, so it
has no dev-only carve-out. The rest are prohibited in any role: they are
not copyleft, their terms restrict *use* (production use, selling,
offering as a service), and each would need its own clause-by-clause
review, so we do not take them on at all:

| License | Status | Reason |
|---------|--------|--------|
| GPL-2.0 | Prohibited (runtime) | Copyleft, requires source disclosure |
| GPL-3.0 | Prohibited (runtime) | Copyleft, requires source disclosure |
| AGPL-3.0 | Prohibited | Network copyleft (§13 triggers without distribution) |
| SSPL | Prohibited | Service copyleft |
| Commons Clause | Prohibited | Commercial restrictions |
| BSL (Business Source) | Prohibited | Usage restrictions |
| Elastic License | Prohibited | Usage restrictions |

---

## Conditional Licenses

These licenses are allowed under specific conditions:

### Copyleft (GPL, LGPL, MPL-2.0) as devDependencies

**Status**: Allowed, no approval needed

Copyleft obligations trigger on distribution. An unmodified
devDependency referenced from `package.json` and the lockfile is never
distributed by us — `node_modules` is not committed and devDependencies
are not in the production bundle or image — so none of the obligations
apply, whether or not the repository is public.

**Conditions**:
- `devDependencies` only, never in the production bundle or image
- Unmodified: no `pnpm patch`, no vendored copy. A patch is a
  distributed Modification once the repository is shared or public
  (a client, a contractor off-site, another legal entity all count);
  it needs an Approved Exception row, must be licensed under the
  dependency's own licence, must keep upstream licence headers, and
  must carry a notice naming that licence, since a diff hunk alone
  does not (MPL-2.0 §3.1, GPL §4-5)
- AGPL is excluded from this rule (see Prohibited Licenses)

Basis: GPLv3 §0/§2 (only "conveying" carries conditions), GPLv2 §0
("the act of running the Program is not restricted"), MPL-2.0 §3 (every
obligation begins "if You distribute") and the MPL FAQ ("only creates
obligations for you if you want to distribute the software outside your
organization").

Current uses: `@axe-core/playwright` and `axe-core` (MPL-2.0), the e2e
accessibility audit in `tests/e2e/axe.spec.ts`.

### LGPL (any version) at runtime

**Status**: Exception required

**Allowed when**:
- Dynamic linking only (no static bundling)
- Used as a separate library/service
- Not bundled into the application output

### MPL-2.0 at runtime

**Status**: Exception required

MPL-2.0 is file-level copyleft: its obligations attach to the MPL-licensed
files themselves, not to the application that uses them, so an unmodified
MPL dependency in the runtime bundle does not pull our code under MPL.
It still needs an Approved Exception row, because distribution of the
bundle (Docker image, standalone output) carries MPL §3 obligations for
those files: keep licence headers, make the MPL source available, and
publish any modification to an MPL file under MPL-2.0.

**Allowed when**:
- Unmodified (no `pnpm patch`, no vendored copy)
- Approved Exception row below, naming the package and where it is used

---

## Verification Process

Before adding any dependency:

```bash
pnpm licenses list
```

Then, in order:

1. On the Allowed list → fine in any role.
2. GPL, LGPL or MPL-2.0 *and* a `devDependency` *and* unmodified → fine,
   no approval needed.
3. Anything else → Approved Exception row required before merge.

---

## Approved Exceptions

| Package | License | Justification | Approved By | Date |
|---------|---------|---------------|-------------|------|
| *None yet* | | | | |

---

## Exception Request Process

1. **Create Request**: File issue with package name, license, justification
2. **Review**: Team lead reviews against criteria
3. **Approval**: Document in table above
4. **CI**: Add to license check allowlist if needed

---

## Resources

- [SPDX License List](https://spdx.org/licenses/)
- [Choose a License](https://choosealicense.com/)
