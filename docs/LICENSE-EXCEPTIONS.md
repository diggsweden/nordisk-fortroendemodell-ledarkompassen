# License Exceptions

> Source of truth: [CLAUDE.md](../CLAUDE.md) section "Licensing Philosophy"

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

These licenses are NOT allowed in runtime code:

| License | Status | Reason |
|---------|--------|--------|
| GPL-2.0 | Prohibited (runtime) | Copyleft, requires source disclosure |
| GPL-3.0 | Prohibited (runtime) | Copyleft, requires source disclosure |
| AGPL-3.0 | Prohibited | Network copyleft |
| SSPL | Prohibited | Service copyleft |
| Commons Clause | Prohibited | Commercial restrictions |
| BSL (Business Source) | Prohibited | Usage restrictions |
| Elastic License | Prohibited | Usage restrictions |

---

## Conditional Licenses

These licenses are allowed under specific conditions:

### LGPL (any version)

**Status**: Exception required

**Allowed when**:
- Dynamic linking only (no static bundling)
- Used as a separate library/service
- Not bundled into the application output

### GPL (any version)

**Status**: Exception required

**Allowed when**:
- Dev dependencies only (not in production bundle)
- CLI tools used during development
- Build tools, linters, formatters

---

## Verification Process

Before adding any dependency:

```bash
pnpm licenses list
```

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
