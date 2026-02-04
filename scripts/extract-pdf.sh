#!/bin/bash
# Extract text from a PDF using Apache Tika and output as markdown with frontmatter.
#
# Usage: ./scripts/extract-pdf.sh path/to/file.pdf
#
# Requires: Tika running at localhost:9998
#   docker compose up tika -d

pdf="$1"
title="${pdf%.pdf}"
title="$(basename "$title")"
md="${pdf%.pdf}.md"

echo "---"               > "$md"
echo "title: $title"    >> "$md"
echo "---"              >> "$md"
echo ""                 >> "$md"
curl -s -T "$pdf" http://localhost:9998/tika -H "Accept: text/plain" >> "$md"

echo "Created $md"
