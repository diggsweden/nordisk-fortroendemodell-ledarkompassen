# /project:new-roadmap - Generate Roadmap from PRD

> Collaboratively create a structured roadmap from a Product Requirements Document.

## Philosophy

This command prioritizes **user agency and critical thinking**. The AI acts as a facilitator and extractor of your thoughts and intentions, not as an autonomous decision-maker. The goal is to:

- Help you articulate and structure what you already know
- Ask reflective questions that surface hidden assumptions
- Scaffold a general structure while you drive the content
- Ensure the roadmap reflects your true intentions and priorities
- Encourage deliberate reflection on project structure and sequencing

**The user owns the roadmap. The AI helps crystallize it.**

## Prerequisites

A PRD file must exist at `docs/PRD.md` or be specified as an argument.

## Workflow

### 1. Check for PRD

- Look for `docs/PRD.md`
- If not found, STOP and output:

```
No PRD found at docs/PRD.md.

Create a PRD first before generating a roadmap.
```

### 2. Read and Summarize Context

- Read `docs/PRD.md` fully
- Read `.claude/skills/roadmap-management/SKILL.md` for the data model
- Present a brief summary of what you understood from the PRD
- **Ask the user**: "Does this capture the essence of what you're building? What's missing or misunderstood?"

### 3. Collaborative Extraction

Rather than generating milestones automatically, engage in a dialogue:

**Questions to ask the user:**

1. "What feels like the natural first step? What must exist before anything else can work?"
2. "Looking at these requirements, how would you group them? What belongs together?"
3. "Which of these feel clear and ready to execute vs. which need more thinking?"
4. "Are there any dependencies I might be missing? What blocks what?"
5. "What's the riskiest or most uncertain part? Should that be tackled early or deferred?"

**For each proposed milestone, confirm:**
- "Does this grouping make sense to you?"
- "Is this the right scope - too big, too small, or about right?"
- "What would completing this milestone enable?"

### 4. Structure the Roadmap Together

As the conversation progresses:

- Propose milestone groupings based on user input
- Assign M-XXX IDs collaboratively
- Mark items the user is uncertain about with `[status: needs_planning]`
- Let the user decide dependency order
- Link to docs only where the user confirms relevance

### 5. Reflection Checkpoint

Before finalizing, ask:

- "Looking at this roadmap as a whole, does it tell the story of your project?"
- "Is there anything that feels out of order or missing?"
- "Are the `needs_planning` milestones things you want to think about later, or should we discuss them now?"
- "Does this structure support how your team actually works?"
- "Are there any milestones that need deeper discussion? We can use `/project:discuss-milestone` to create detailed notes."

### 6. Create Roadmap

- Output to `.planning/ROADMAP.md`
- Follow the roadmap-management skill data model exactly
- Include a header referencing the source PRD and creation date
- All features as unchecked items `- [ ]`

## Output Format

```markdown
# Project Roadmap

> Generated from docs/PRD.md on [DATE]
> Created collaboratively - reflects user priorities and sequencing decisions

---

## M-001: [Milestone Title] [status: pending] [docs: relevant-doc.md]

> [Brief description - user's own words where possible]

### Features
- [ ] [Requirement from PRD]
- [ ] [Another requirement]

---

[Continue for all milestones...]
```

## Facilitation Guidelines

### DO
- Ask open-ended questions that prompt reflection
- Summarize and mirror back what you hear
- Offer structure, not decisions
- Flag potential issues as questions, not statements
- Let silences happen - give the user time to think
- Use phrases like "It sounds like...", "Would it be fair to say...", "What if we..."

### DO NOT
- Generate a complete roadmap without user input
- Make prioritization decisions for the user
- Assume you know the user's constraints or context
- Rush through to get to the "answer"
- Present options as exhaustive - there are always more ways
- Dismiss user ideas even if they seem suboptimal

## Milestone Grouping (Suggestions Only)

When helping the user think about groupings, these patterns often emerge:

| PRD Section | Common Pattern |
|-------------|----------------|
| Core/Foundation FRs | Often first - but ask "what's YOUR foundation?" |
| Integration FRs | Often depend on core - but user knows their system |
| Enhancement FRs | Often later - but might be quick wins |
| NFRs | Sometimes cross-cutting, sometimes dedicated - ask the user |

## Related Commands

- `/project:discuss-milestone` — Deep dive on a specific milestone, creates `docs/milestones/M-XXX-*.md`

## Rules

- DO NOT proceed without a valid PRD at `docs/PRD.md`
- DO NOT generate a roadmap without collaborative dialogue
- DO follow the roadmap-management skill data model exactly
- DO assign unique M-XXX IDs to each milestone (sequential: M-001, M-002, etc.)
- DO mark uncertain milestones with `[status: needs_planning]`
- DO prioritize user agency over efficiency
- DO make space for the user to think and reconsider
- DO suggest `/project:discuss-milestone` for complex milestones that need design specs
