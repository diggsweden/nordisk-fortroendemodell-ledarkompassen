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

{
  echo 'A git commit was just created. Check if any documentation needs updating.'
  echo
  echo 'DIFF:'
  # HEAD~1..HEAD only: a bare `git diff HEAD~1` also folds in whatever is
  # still uncommitted in the working tree.
  git diff HEAD~1 HEAD 2>/dev/null | head -200
  echo
  echo 'DOCS:'
  cat CLAUDE.md docs/*.md formsurf/docs/*.md 2>/dev/null
  echo
  echo 'Check if the code changes invalidate any claims the docs make (wrong file paths, removed features, renamed components, changed APIs, new services not documented). ONLY flag genuine staleness. If issues found, list them concisely. If consistent, say exactly: No documentation updates needed.'
} | claude -p --model claude-sonnet-4-6 2>/dev/null | head -20 | jq -Rs '
  # Clean verdict: stay silent. Findings: show the user (systemMessage) and
  # hand them to Claude for this turn (additionalContext) so it can act.
  if test("^\\s*No documentation updates needed") then empty
  else {
    systemMessage: .,
    hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: . }
  } end'
