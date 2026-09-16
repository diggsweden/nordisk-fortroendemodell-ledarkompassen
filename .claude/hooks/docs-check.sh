#!/bin/sh
# PostToolUse(Bash) hook: after a git commit, ask Claude whether the diff
# invalidates anything the docs claim.
#
# The hook's `if: Bash(git commit:*)` filter is best-effort — Claude Code runs
# the hook regardless of the pattern whenever the command contains $(), backticks
# or $VAR — so the real gate is here, on the literal command text from stdin.
set -u

input=$(cat)
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // ""')

case "$cmd" in
  *"git commit"*) ;;
  *) exit 0 ;;
esac

# The commit may have run from a subdirectory; the docs live at the root.
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

# Only docs that make claims a code diff can break: paths, services,
# registries, spec and helper names, dependency roles. Requirements and dated
# write-ups are left out. CLAUDE.md is listed even though `claude -p` loads it
# as project instructions: a model audits what the prompt calls DOCS, not its
# own instructions. LICENSE-EXCEPTIONS.md names current uses by package and
# spec path and leans on how the Docker and Upsun builds install, so it can
# go stale like any other.
DOCS='
CLAUDE.md
docs/ARCHITECTURE.md
docs/ACCESSIBILITY.md
docs/LICENSE-EXCEPTIONS.md
formsurf/docs/architecture.md
formsurf/docs/ai-assistant-flow.md
'

{
  echo 'A git commit was just created. Check if any documentation needs updating.'
  echo
  echo 'FILES CHANGED:'
  # HEAD~1..HEAD only: a bare `git diff HEAD~1` also folds in whatever is
  # still uncommitted in the working tree. The stat is never truncated, so a
  # renamed or added file cannot hide past the diff cap below.
  git diff --stat HEAD~1 HEAD 2>/dev/null
  echo
  echo 'DIFF (fixtures and lockfiles omitted):'
  git diff HEAD~1 HEAD -- . ':!**/fixtures/**' ':!pnpm-lock.yaml' 2>/dev/null | head -600
  echo
  echo 'DOCS:'
  for doc in $DOCS; do
    echo "=== $doc"
    cat "$doc" 2>/dev/null
    echo
  done
  echo 'Check if the code changes invalidate any claims the docs make (wrong file paths, removed features, renamed components, changed APIs, new services not documented). ONLY flag genuine staleness. If issues found, list them concisely. If consistent, say exactly: No documentation updates needed.'
} | claude -p --model claude-sonnet-4-6 2>/dev/null | head -20 | jq -Rs '
  # Clean verdict, or a `claude` that failed and printed nothing: stay silent.
  # Findings go to the user only (systemMessage), never into the parent
  # session as additionalContext: the nested model read the raw commit diff,
  # which can carry third-party text from ingested knowledge files, and a
  # "treat as untrusted" prefix is a request to the model, not a boundary.
  # The user decides what to do with the findings.
  if . == "" or test("^\\s*No documentation updates needed") then empty
  else { systemMessage: . } end'
