#!/bin/sh
# Dump a stored analysis out of Valkey into dev-reports/ for the report preview
# harnesses: /dev/report (HTML) and /api/dev/report-pdf (PDF). Stored analyses
# expire; a fixture on disk renders forever.
#
# Usage:
#   scripts/get-report.sh <uuid>            # local docker compose valkey (default)
#   scripts/get-report.sh --upsun <uuid>    # Upsun production valkey
#
# Options:
#   --db N      Valkey logical DB (default: $VALKEY_DB, else 0; the test
#               profile stores on DB 1)
#   --upsun     read from Upsun instead of the local compose stack
set -eu

UUID=''
SOURCE='local'
DB="${VALKEY_DB:-0}"

while [ $# -gt 0 ]; do
  case "$1" in
    --upsun) SOURCE='upsun' ;;
    --local) SOURCE='local' ;;
    --db) DB="${2:-}"; shift ;;
    --db=*) DB="${1#--db=}" ;;
    -*) echo "Unknown option: $1" >&2; exit 1 ;;
    *) UUID="$1" ;;
  esac
  shift
done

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

case "$DB" in
  *[!0-9]* | '')
    echo "Not a DB number: $DB" >&2
    exit 1
    ;;
esac

REPO="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"
OUT_DIR="$REPO/dev-reports"
mkdir -p "$OUT_DIR"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT

if [ "$SOURCE" = upsun ]; then
  if ! command -v upsun >/dev/null 2>&1; then
    echo 'Upsun CLI is not installed. Exiting.' >&2
    exit 1
  fi

  # Single quotes keep $VALKEY_* for the remote shell; the UUID is spliced in
  # locally, which is why it is validated above.
  upsun ssh -p 32hkfuqvoipsm -e main --app frontend -- \
    'valkey-cli -h "$VALKEY_HOST" -p "$VALKEY_PORT" --no-auth-warning \
       ${VALKEY_USERNAME:+--user "$VALKEY_USERNAME"} ${VALKEY_PASSWORD:+-a "$VALKEY_PASSWORD"} \
       get analysis:'"$UUID" > "$TMP"
else
  if ! docker compose version >/dev/null 2>&1; then
    echo 'docker compose is not available. Exiting.' >&2
    exit 1
  fi

  # The compose file lives one level above the app; -T keeps stdout a clean pipe.
  docker compose -f "$REPO/../docker-compose.yml" exec -T valkey \
    valkey-cli -n "$DB" get "analysis:$UUID" > "$TMP"
fi

# A missing key is not an error for valkey-cli: it prints an empty line and
# exits 0 — so test the payload, not just the file's existence.
if [ -z "$(tr -d '\n\r\t ' < "$TMP")" ]; then
  echo "No analysis stored under analysis:$UUID (db $DB, source $SOURCE)" >&2
  exit 1
fi

mv "$TMP" "$OUT_DIR/$UUID.json"
trap - EXIT

echo "Report stored. View it at:"
echo "  HTML: http://localhost:3000/dev/report?file=$UUID.json"
echo "  PDF:  http://localhost:3000/api/dev/report-pdf?file=$UUID.json"
