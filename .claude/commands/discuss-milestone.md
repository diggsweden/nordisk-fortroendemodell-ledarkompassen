# /project:discuss-milestone — Milestone Discussion

> Facilitate thinking about a milestone. Capture what emerges.

## Philosophy

Milestone documents should emerge from human thinking, not AI-generated templates. This command helps you think through a milestone and captures the result — nothing more.

**The output is temporary** — delete the file after the milestone is complete. Code is the source of truth.

## Prerequisites

- `docs/ROADMAP.md` must exist
- A milestone ID (M-XXX) to discuss

## Workflow

### 1. Load Context

- Read `docs/ROADMAP.md` to find the milestone
- Check if `docs/milestones/M-XXX-*.md` already exists
- If exists, read it and continue from there

### 2. Ask One Question

"What do you want to work through?"

Let the user lead. They might want to:
- Think through a technical approach
- Clarify scope
- Work through unknowns
- Capture decisions already made
- Something else entirely

### 3. Follow the Conversation

Listen. Ask clarifying questions. Help them articulate what they're thinking.

Don't:
- Push toward a template
- Suggest sections they should have
- Generate content they didn't express

### 4. Capture What Emerged

At the end, offer to save what was discussed to `docs/milestones/M-XXX-<slug>.md`.

The format should match what was actually discussed — if it was a design spec, write a design spec. If it was scope notes, write scope notes. If it was a single decision, write that decision.

No boilerplate. No empty sections. Just what was discussed.

### 5. Link from Roadmap

If this is a new file, offer to add a reference in `docs/ROADMAP.md`:

```markdown
> **Notes**: [milestones/M-XXX-slug.md](milestones/M-XXX-slug.md)
```

## Rules

- Keep it concise — summarize, distill, use fewer words
- No boilerplate — only what was actually discussed
- Ask before writing to a file
