#!/bin/sh
# Dump a stored analysis out of Valkey into dev-reports/ for the PDF preview
# harness (/api/dev/report-pdf). Usage: scripts/get-report.sh <uuid>
set -eu

UUID="${1:-}"

if [ -z "$UUID" ]; then
  echo 'No report provided. Provide report UUID.' >&2
  exit 1
fi

# The UUID becomes both a Valkey key fragment and a filename — keep it to the
# characters a UUID actually has so neither can be steered elsewhere.
case "$UUID" in
  *[!0-9A-Fa-f-]* | '')
    echo "Not a UUID: $UUID" >&2
    exit 1
    ;;
esac

if ! command -v upsun >/dev/null 2>&1; then
  echo 'Upsun CLI is not installed. Exiting.' >&2
  exit 1
fi

OUT_DIR="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)/dev-reports"
mkdir -p "$OUT_DIR"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT

# Single quotes keep $VALKEY_* for the remote shell; the UUID is spliced in
# locally, which is why it is validated above.
upsun ssh -p 32hkfuqvoipsm -e main --app frontend -- \
  'valkey-cli -h "$VALKEY_HOST" -p "$VALKEY_PORT" --no-auth-warning \
     ${VALKEY_USERNAME:+--user "$VALKEY_USERNAME"} ${VALKEY_PASSWORD:+-a "$VALKEY_PASSWORD"} \
     get analysis:'"$UUID" > "$TMP"

# A missing key is not an error for valkey-cli: it prints nothing and exits 0.
if [ ! -s "$TMP" ]; then
  echo "No analysis stored under analysis:$UUID" >&2
  exit 1
fi

mv "$TMP" "$OUT_DIR/$UUID.json"
trap - EXIT

echo "Report stored. View at http://localhost:3000/api/dev/report-pdf?file=$UUID.json"
