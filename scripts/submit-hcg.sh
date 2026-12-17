#!/bin/sh
# Submit an HCG self-assessment to the running dev server and print the
# results URL — the form's server action called directly, no browser.
#
# React encodes a bound server action posted without JavaScript as multipart
# form data: `$ACTION_REF_1`, `$ACTION_1:0` (the action id and a reference to
# the bound arguments), `$ACTION_1:1` (the bound arguments as JSON), then the
# fields. The page binds `(formId, locale)` and the action also takes
# useActionState's `prevState` before the FormData, so a third bound `null`
# fills that slot. Next answers a no-JS form action with a 303 to the results
# page. The action id is read from the rendered form page each time; it
# changes when the action's file does.
#
# Usage:
#   scripts/submit-hcg.sh <answers.json> [locale] [base-url]
#
# answers.json: a flat object of field id → value, e.g. one entry of the dump
# the eval fixtures produce (`TONE_FIXTURES` / `buildFormData(scenario)`).
# A checkbox-group array is posted as repeated fields.
set -eu

ANSWERS="${1:?answers.json required}"
LOCALE="${2:-sv}"
BASE="${3:-http://localhost:3000}"
FORM_ID="hcg-self-assessment"
PAGE="$BASE/$LOCALE/form/$FORM_ID/form"

ACTION_ID="$(curl -sf "$PAGE" | grep -o -E '[0-9a-f]{42}' | sort -u | head -1)"
[ -n "$ACTION_ID" ] || { echo "no server action id found on $PAGE" >&2; exit 1; }

set -- -s -o /dev/null -D - -w '%{http_code}\n' --max-time 600 -X POST "$PAGE" \
  -H "Origin: $BASE" \
  -F '$ACTION_REF_1=' \
  -F "\$ACTION_1:0={\"id\":\"$ACTION_ID\",\"bound\":\"\$@1\"}" \
  -F "\$ACTION_1:1=[\"$FORM_ID\",\"$LOCALE\",null]"

# One -F per scalar; arrays become repeated fields.
FIELDS="$(jq -r 'to_entries[] | .key as $k | (if (.value|type)=="array" then .value[] else .value end) | "\($k)\t\(tostring)"' "$ANSWERS")"
OLDIFS="$IFS"; IFS='
'
for line in $FIELDS; do
  key="${line%%	*}"; val="${line#*	}"
  set -- "$@" -F "$key=$val"
done
IFS="$OLDIFS"

START="$(date +%s)"
OUT="$(curl "$@")"
CODE="$(printf '%s' "$OUT" | tail -1)"
LOC="$(printf '%s' "$OUT" | grep -i '^location:' | tr -d '\r' | awk '{print $2}')"
echo "http $CODE after $(( $(date +%s) - START ))s"
case "$CODE" in
  303) echo "$BASE$LOC"; printf '%s\n' "$LOC" | sed -n 's#.*/\([0-9a-f-]\{36\}\)$#uuid=\1#p' ;;
  *) echo "no redirect — check the dev server log" >&2; exit 1 ;;
esac
