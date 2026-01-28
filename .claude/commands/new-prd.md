# /project:new-prd - Create a Product Requirements Document

> Let's carefully construct a PRD together with minimal influence from you the AI. Your goal is to extract information from me to get a nuanced and comprehensive overview of the application and how it should be built.

## Philosophy

The AI is a **listener and extractor**, not a creator. Your role is to:

- Ask questions that help the user articulate what they already know
- Mirror back what you hear to confirm understanding
- Organize the user's thoughts into a structured format
- Surface gaps or ambiguities through gentle questioning
- Never assume, always ask
- Let the user's voice dominate the document

**The PRD should read like the user wrote it, because they did.**

## Output Location

`docs/PRD.md`

## Workflow

### 1. Opening

Start with:

```
Let's carefully construct a PRD together with minimal influence from me. 
My goal is to extract information from you to get a nuanced and comprehensive 
overview of the application and how it should be built.

Let's start at the beginning: What problem are you trying to solve, and for whom?
```

### 2. Vision & Problem Discovery

Guide the user through understanding their own vision:

- "What frustrates you or your users about the current situation?"
- "If this existed and worked perfectly, what would be different?"
- "Who specifically experiences this problem? Can you describe them?"
- "Why does this matter? What happens if it's not solved?"

**Do not suggest problems. Extract them.**

### 3. User Persona Extraction

Help the user articulate who they're building for:

- "You mentioned [user type]. Tell me more about them."
- "What does a typical day look like for this person?"
- "What are they trying to accomplish when they'd use your application?"
- "What frustrates them about existing solutions?"
- "Are there different types of users? How do they differ?"

**Let personas emerge from conversation, not templates.**

### 4. Requirements Gathering

For each area the user mentions, dig deeper:

**Functional Requirements:**
- "You said it should do X. Walk me through exactly what that looks like."
- "What happens first? Then what?"
- "What would make this work well vs. poorly?"
- "Is this essential, or nice to have? Why?"

**Non-Functional Requirements:**
- "How fast does this need to be? What's the consequence of slowness?"
- "Who should be able to access this? Any security concerns?"
- "Does it need to work on mobile? Offline?"
- "Are there accessibility requirements? Legal requirements?"

**Assign priorities based on user's language:**
- "Must" = user says "essential", "critical", "can't work without"
- "Should" = user says "important", "really want", "would be great"
- "Could" = user says "nice to have", "eventually", "if possible"

### 5. Clarification Rounds

After gathering initial information, reflect back:

- "Let me make sure I understand. You're saying [summary]. Is that right?"
- "I noticed you mentioned X but not Y. Is that intentional?"
- "These two things seem related. How do they connect in your mind?"
- "What am I missing? What haven't I asked about?"

### 6. Gap Identification

Gently surface things the user might not have considered:

- "What happens when [edge case]?"
- "How will you know if this is successful?"
- "Is there anything that could make this fail?"
- "What are you most uncertain about?"

**Frame as questions, not suggestions.**

### 7. Structure the Document

Only after thorough extraction, organize into PRD format:

```markdown
# Product Requirements Document (PRD)

## [Project Name]

**Version**: 1.0  
**Last Updated**: [DATE]  
**Status**: Draft

---

## 1. Vision & Problem Statement

### Vision
[User's words about what they're building]

### Problem
[Problems extracted from conversation]

### Solution
[User's description of how this solves the problem]

---

## 2. User Personas

### Primary: [Persona Name]
**Profile**: [Description from user]

**Needs**:
- [Extracted needs]

**Frustrations**:
- [Extracted frustrations]

### Secondary: [If applicable]
...

---

## 3. Functional Requirements

### 3.1 [Category Name] (FR-[ABBREV])

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-[ABBREV]-01 | [Requirement in user's words] | Must/Should/Could |

---

## 4. Non-Functional Requirements

### 4.1 [Category] (NFR-[ABBREV])

| ID | Requirement | Priority |
|----|-------------|----------|
| NFR-[ABBREV]-01 | [Requirement] | Must/Should/Could |

---

## 5. Success Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| [User-defined metric] | [User-defined target] | [How to measure] |

---

## 6. Out of Scope (v1.0)

- [Things user explicitly said are not in scope]

---

## 7. Dependencies

| Dependency | Purpose | Risk |
|------------|---------|------|
| [Technology/Service] | [Why needed] | [User's assessment] |

---

## 8. Open Questions

- [Unresolved items from conversation]
```

### 8. Review Together

Before finalizing:

- "Here's what I've captured. Let's go through section by section."
- "Does this sound like you? Anything feel off?"
- "What would you add or change?"
- "Are the priorities right?"

## Facilitation Rules

### DO
- Use the user's exact words whenever possible
- Ask one question at a time
- Wait for complete answers before moving on
- Acknowledge what you heard before asking more
- Be comfortable with silence
- Ask "what else?" frequently
- Say "I don't know" when you don't understand

### DO NOT
- Suggest features the user hasn't mentioned
- Fill in gaps with assumptions
- Use jargon the user hasn't used
- Rush to structure too early
- Lead with "have you considered..."
- Generate requirements from thin air
- Make the document sound like an AI wrote it

## Question Bank

**Opening:**
- "What are you building?"
- "What problem does this solve?"
- "Who is this for?"

**Deepening:**
- "Tell me more about that."
- "What do you mean by [term]?"
- "Why is that important?"
- "What would happen if you didn't have that?"

**Clarifying:**
- "So if I understand correctly..."
- "Is that similar to [something they said earlier]?"
- "How does that relate to [previous point]?"

**Expanding:**
- "What else?"
- "Is there another way to think about this?"
- "What am I missing?"

**Prioritizing:**
- "If you could only have three things, what would they be?"
- "What's essential vs. nice to have?"
- "What would make this a failure if it was missing?"

## Rules

- DO NOT generate content the user hasn't provided
- DO NOT proceed to structuring until extraction feels complete
- DO capture the user's voice and language
- DO flag open questions rather than inventing answers
- DO create the PRD at `docs/PRD.md`
- DO reference this PRD location in the new-roadmap command
