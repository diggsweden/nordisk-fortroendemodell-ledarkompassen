# Suggested CLAUDE.md Improvements

> These are minor suggestions to reduce repeated instructions across AI tools.

## 1. Add LLM Model Preference

**Location**: Quick Reference table

**Reason**: PRD Open Question #1 asks "Which LLM provider(s) to support initially?" — once decided, add to CLAUDE.md so all AI tools use the same model.

**Suggested addition**:

```markdown
| **LLM** | Claude Sonnet 4 (primary), GPT-4o (fallback) |
```

This prevents AI coding tools from guessing and ensures consistency across Cursor, Claude Code, and OpenCode.

---

## 2. No Other Changes Needed

CLAUDE.md is comprehensive and well-structured. It already includes:

- Architecture overview with clear diagrams
- Key directories and file purposes
- Code conventions with examples
- Testing philosophy
- Security requirements
- Common commands
- Do/Don't guidelines

All Cursor rules, Claude commands, and OpenCode config reference existing CLAUDE.md sections — no additional content is required.

---

## Status

| Suggestion | Priority | Action |
|------------|----------|--------|
| Add LLM model preference | Medium | Waiting on team decision (PRD Open Question #1) |
