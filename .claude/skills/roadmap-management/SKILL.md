---
name: roadmap-management
description: Structured roadmap management with Milestones, Features, dependencies, and status tracking. Use when working with project roadmaps, planning milestones, or tracking feature progress.
triggers:
  - editing .planning/ROADMAP.md
  - working on milestone features
  - asked to update roadmap status
  - planning new milestones
  - checking project progress
---

# Roadmap Management

This skill defines the data model and rules for managing project roadmaps with Milestones and Features.

## Data Model

### Milestone Structure

Each milestone uses inline markers for metadata:

```markdown
## M-001: Milestone Title [status: pending] [depends: M-002, M-003] [docs: docs/spec.md]

> Description of what this milestone achieves

### Features
- [ ] Feature description
- [ ] Another feature
- [x] Completed feature
```

### Inline Markers

| Marker | Required | Format | Example |
|--------|----------|--------|---------|
| `[status: X]` | Yes | One of: `pending`, `in_progress`, `needs_planning` | `[status: pending]` |
| `[depends: X]` | No | Comma-separated milestone IDs | `[depends: M-001, M-002]` |
| `[docs: X]` | No | Comma-separated file paths | `[docs: docs/API.md, docs/ARCH.md]` |
| `[owner: X]` | No | Username with @ prefix | `[owner: @alice]` |

### Status Values

| Status | Meaning | Agent Behavior |
|--------|---------|----------------|
| `pending` | Default state, not yet started | Can transition to `in_progress` if dependencies met |
| `in_progress` | Active work underway | Track feature completion, suggest status updates |
| `needs_planning` | Blocked until planning session | **DO NOT start work** - prompt user to plan first |

### Milestone ID Convention

Use `M-XXX` format (e.g., `M-001`, `M-002`) for:

- Stable references across file changes
- Easy dependency declaration
- Team communication clarity

IDs should be sequential and unique within the roadmap.

## Validation Rules

### Required Validations

1. **Unique IDs**: All milestone IDs must be unique
2. **Valid Status**: Status must be one of the three allowed values
3. **No Circular Dependencies**: Dependency graph must be acyclic
4. **Valid Dependency References**: All `[depends: X]` must reference existing milestone IDs
5. **Feature Syntax**: Features must use checkbox syntax `- [ ]` or `- [x]`

### Dependency Resolution

Before transitioning a milestone to `in_progress`:

1. Check all milestones in `[depends: ...]`
2. Verify each dependency has all features completed (`- [x]`)
3. If any dependency is incomplete, warn the user about blockers

```
Dependency Graph Example:

M-001 (no deps)
  └── M-002 [depends: M-001]
        └── M-003 [depends: M-001, M-002]
              └── M-004 [depends: M-003]
```

## Agent Behavior Guidelines

### 1. Never Start Work on `needs_planning`

When a milestone has `[status: needs_planning]`:

- DO NOT begin implementing features
- Prompt the user: "This milestone requires a planning session before work can begin. Would you like to schedule time to refine the requirements?"
- Wait for explicit user confirmation that planning is complete before changing status

### 2. Check Dependencies Before `in_progress`

Before starting work on a milestone:

1. Read the roadmap file
2. Parse dependency markers
3. Check if all dependent milestones have completed features
4. If blockers exist, inform user: "Milestone M-002 depends on M-001, which has incomplete features: [list]. Complete these first or remove the dependency."

### 3. Auto-Suggest Status Updates

When all features in a milestone are checked:

- Suggest updating status or archiving the milestone
- Example: "All features in M-001 are complete. Should I update the status or mark dependent milestones as ready?"

### 4. Read Referenced Documentation if present

When starting work on a milestone with `[docs: ...]`:

1. Parse the docs marker
2. Read each referenced file
3. Use the documentation context when implementing features

## Example Valid Roadmap

```markdown
# Project Roadmap

> Generated from docs/PRD.md

---

## M-001: Core Framework [status: in_progress] [docs: docs/ARCHITECTURE.md]

> Foundation for the entire system

### Features
- [x] Set up project structure
- [x] Configure TypeScript
- [ ] Add testing framework

---

## M-002: API Layer [status: pending] [depends: M-001] [docs: docs/API.md]

> REST API implementation

### Features
- [ ] Define routes
- [ ] Add authentication
- [ ] Implement rate limiting

---

## M-003: Voice Integration [status: needs_planning] [depends: M-001, M-002]

> Voice-based form interactions - requires stakeholder input

### Features
- [ ] TBD after planning session

---

## M-004: Production Hardening [status: pending] [depends: M-002, M-003] [docs: docs/PRODUCTION.md]

> Security, performance, and observability

### Features
- [ ] Rate limiting
- [ ] Bot protection
- [ ] OpenTelemetry instrumentation
```

## Example Invalid Entries

### Missing Status

```markdown
## M-001: Missing Status

> This is invalid - no [status: X] marker
```

### Circular Dependency

```markdown
## M-001: First [status: pending] [depends: M-002]
## M-002: Second [status: pending] [depends: M-001]
```

### Invalid Dependency Reference

```markdown
## M-001: Valid [status: pending] [depends: M-999]
<!-- M-999 doesn't exist -->
```

### Invalid Status Value

```markdown
## M-001: Bad Status [status: done]
<!-- "done" is not a valid status -->
```

## Parsing Rules

When reading a roadmap file:

1. **Milestone Header**: Match `## M-\d{3}: .+ \[status: \w+\]`
2. **Inline Markers**: Extract `\[(\w+): ([^\]]+)\]` patterns
3. **Description**: First blockquote after header
4. **Features Section**: Look for `### Features` followed by checkbox list
5. **Feature Items**: Match `- \[([ x])\] (.+)` for status and description

### Regex Patterns

```
Milestone ID:     M-\d{3}
Status Marker:    \[status: (pending|in_progress|needs_planning)\]
Depends Marker:   \[depends: (M-\d{3}(?:, M-\d{3})*)\]
Docs Marker:      \[docs: ([^\]]+)\]
Owner Marker:     \[owner: @(\w+)\]
Feature Item:     - \[([ x])\] (.+)
```

## Verification Checklist

When validating a roadmap:

- [ ] All milestones have unique M-XXX IDs
- [ ] All milestones have a valid `[status: X]` marker
- [ ] No circular dependencies in the graph
- [ ] All dependency references point to existing milestones
- [ ] All features use proper checkbox syntax
- [ ] Referenced docs in `[docs: X]` exist
