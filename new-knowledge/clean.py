#!/usr/bin/env python3
"""Per-source noise stripper for HCG RAG knowledge base.

Reads from new-knowledge/raw/, writes to new-knowledge/clean/.
Each source has its own cleaning rules based on filename prefix.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

RAW = Path(__file__).parent / "raw"
CLEAN = Path(__file__).parent / "clean"


def common_md_strip(text: str) -> str:
    """Patterns shared across many sources."""
    # Strip image references (RAG can't use them)
    text = re.sub(r"!\[[^\]]*\]\([^)]+\)", "", text)
    # Strip "Skip to (main) content / huvudinnehåll / etc" links of various languages
    text = re.sub(
        r"\[(Skip to (?:main )?content|Hoppa (?:till|över)[^\]]*|Gå till huvudinnehåll|Siirry pääsisältöön)[^\]]*\]\([^)]+\)",
        "",
        text,
        flags=re.IGNORECASE,
    )
    # Collapse 3+ blank lines to 2
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text


def clean_digdir(text: str) -> str:
    """Strip the global Temaoversikt nav and footer chrome."""
    # The Temaoversikt block always comes before the first ^# (the real H1).
    # Drop everything up to (but not including) the first level-1 heading.
    lines = text.split("\n")
    out = []
    started = False
    for ln in lines:
        if not started:
            if re.match(r"^#\s[^#]", ln):
                started = True
                out.append(ln)
        else:
            out.append(ln)
    text = "\n".join(out) if started else text

    # Footer: anything from "## Kontaktinformasjon" or "## Følg oss" onward
    text = re.sub(r"\n##\s+(Kontaktinformasjon|Følg oss|Hjelp|Om Digdir|Ansvarlig myndighet)[\s\S]*$", "", text)
    return text


def clean_eif(text: str) -> str:
    """Strip EU portal boilerplate."""
    patterns = [
        r"All official European Union website addresses are in the \*\*europa\.eu\*\* domain\.",
        r"This site uses cookies\.[^\n]*",
        r"As a signed-in user you can create content[^\n]*",
        r"This is a machine translation provided by the European Commission[^\n]*\.\s*\[Please read[^\]]*\]\([^)]+\)",
        r"\[Permalink\]\([^)]+\)",
        r"\[Sign in\]\([^)]+\)",
        r"\[Create an account\]\([^)]+\)",
        r"\[See all EU institutions and bodies\]\([^)]+\)",
        r"How do you know\?",
        r"\[\d+ members\]\([^)]+\)",
        r"^\s*-\s*\[(?:SEMIC|Semantics - SEMIC)\]\([^)]+\)\s*$",
        r"^\s*\[!\[European Commission logo\][^\n]+$",  # logo link
    ]
    for p in patterns:
        text = re.sub(p, "", text, flags=re.MULTILINE)
    # Strip the "share/social" lines
    text = re.sub(r"^\s*-?\s*\[(Share|Print|Subscribe)[^\]]*\]\([^)]+\)\s*$", "", text, flags=re.MULTILINE)
    # Strip pre-content menu trough — everything before first "^# \d\."
    m = re.search(r"^# \d+\\?\.\s", text, flags=re.MULTILINE)
    if m:
        text = text[m.start():]
    # Footer "Related" / "Contact" sections
    text = re.sub(r"\n#+\s+(Related (links|content)|Contact|Footer|Last update)[\s\S]*$", "", text, flags=re.IGNORECASE)
    return text


def clean_eu_declaration(text: str) -> str:
    """EUR-Lex page chrome."""
    patterns = [
        r"\[My EUR-Lex\]\([^)]+\)",
        r"Choose the experimental features you want to try",
        r"Access to European Union law",
        r"Official EU languages:",
        r"^\s*-?\s*\[(български|español|čeština|dansk|Deutsch|eesti keel|ελληνικά|English|français|Gaeilge|hrvatski|italiano|latviešu|lietuvių|magyar|Malti|Nederlands|polski|português|română|slovenčina|slovenščina|suomi|svenska)\]\([^)]+\)\s*$",
    ]
    for p in patterns:
        text = re.sub(p, "", text, flags=re.MULTILINE)
    # Cut everything before the proclamation start
    m = re.search(r"The European Parliament, the Council and the Commission solemnly proclaim", text)
    if m:
        text = text[m.start():]
    return text


def clean_wikipedia(text: str) -> str:
    """Wikipedia chrome — keep article body, drop refs/See also/External links/etc."""
    # Strip [edit] markers
    text = re.sub(r"\[\s*edit\s*\]\([^)]+\)", "", text)
    # Strip footnote links like [1]
    text = re.sub(r"\[\\?\[(\d+)\\?\]\]\([^)]+\)", "", text)
    # Strip references section + everything below
    text = re.sub(r"\n##\s+(References|See also|External links|Notes|Further reading|Bibliography)[\s\S]*$", "", text)
    # Strip "Not to be confused with..."
    text = re.sub(r"^Not to be confused with[^\n]*", "", text, flags=re.MULTILINE)
    # Strip [citation needed] markers
    text = re.sub(r"\[\s*_?\[?citation needed\]?_?\s*\]\([^)]+\)", "", text, flags=re.IGNORECASE)
    text = re.sub(r"\\\[\s*_\[citation needed\]\([^)]+\)_\s*\\?\]", "", text, flags=re.IGNORECASE)
    return text


def clean_vm_fi(text: str) -> str:
    """vm.fi language switcher and gov breadcrumbs."""
    patterns = [
        r"^Government and ministries\s*$",
        r"^This page is in Finnish\.[^\n]*",
        r"^Den här sidan är på finska\.[^\n]*",
        r"^Taat sijđo lii suomâkielân[^\n]*",
        r"^Tät seidd lij lääʹddǩiõʹlle[^\n]*",
        r"^Tämä sivu on suomeksi[^\n]*",
        r"^\s*\[Go to the (?:English|Swedish) site[^\]]*\]\([^)]+\)\s*$",
        r"^\s*\[Gå till den svenska versionen[^\]]*\]\([^)]+\)\s*$",
        r"^\s*\[Sirduu anarâškielâlijd sijđoid[^\]]*\]\([^)]+\)\s*$",
        r"^\s*\[Sirddu lääʹddǩiõllsaž seiddõʹsse[^\]]*\]\([^)]+\)\s*$",
    ]
    for p in patterns:
        text = re.sub(p, "", text, flags=re.MULTILINE)
    # Top breadcrumb chain — Finnish Government / Ministry of Finance etc., before the article H1
    m = re.search(r"^#\s+Easing the management", text, flags=re.MULTILINE)
    if m:
        text = text[m.start():]
    # Strip footer Site map / Accessibility statement / Contact-style block
    text = re.sub(r"\n##\s+(Site map|Contact|Accessibility|Privacy|Other websites)[\s\S]*$", "", text, flags=re.IGNORECASE)
    return text


def clean_eoppiva(text: str) -> str:
    """Vimeo player chrome and lesson-progress indicators."""
    patterns = [
        # Vimeo player UI rendered as headings or labels
        r"^Playing in picture-in-picture\s*$",
        r"^# (?:More options|Settings)\s*$",
        r"^(?:Quality|Speed|CC/subtitles|Auto|Normal|Off)\s*$",
        r"^CC/subtitlesSettingsTranscriptPicture-in-PictureFullscreen\s*$",
        # Inline player time/control text
        r"^\d{2}:\d{2}\s*$",
        # End-of-lesson navigation indicators
        r"^Unstarted\s*$",
        r"^\d{1,3}% Completed\s*$",
        r"^Gå till nästa avsnitt\s*$",
        # Vimeo "X from eOppiva on Vimeo" footer line
        r"^[A-Za-zåäöÅÄÖ_]+ from eOppiva on Vimeo\s*$",
    ]
    for p in patterns:
        text = re.sub(p, "", text, flags=re.MULTILINE)
    # Strip the "Anvisning: ... CC-ikonen ..." caption-instruction line
    text = re.sub(r"^Anvisning: Du får på textningen[^\n]*$", "", text, flags=re.MULTILINE)
    return text


def clean_forum(text: str) -> str:
    """Forum Statskontoret heavy top nav (already pre-existing in new-knowledge/)."""
    # Cut everything before the article H1
    m = re.search(r"^#\s+Från behovsdriven utveckling", text, flags=re.MULTILINE)
    if m:
        text = text[m.start():]
    # Footer "Mer från Forum" / "Kontakta oss" etc.
    text = re.sub(r"\n##\s+(Mer från Forum|Kontakta oss|Senast uppdaterad)[\s\S]*$", "", text)
    return text


def clean_pdf(text: str) -> str:
    """Plain pdftotext output — strip running headers/footers/page numbers."""
    # Common page footer pattern: a bare number on its own line
    lines = text.split("\n")
    out = []
    for ln in lines:
        s = ln.strip()
        # Skip "N (M)" page numbers like "2 (114)"
        if re.fullmatch(r"\d+\s*\(\s*\d+\s*\)", s):
            continue
        # Skip standalone page numbers
        if re.fullmatch(r"\d+", s) and len(s) <= 4:
            continue
        out.append(ln)
    text = "\n".join(out)
    # Collapse spaces that pdftotext -layout introduces for column alignment
    text = re.sub(r"[ ]{3,}", "  ", text)
    return text


RULES = [
    ("digdir-", clean_digdir),
    ("eif-", clean_eif),
    ("eu-declaration", clean_eu_declaration),
    ("wiki-", clean_wikipedia),
    ("vm-fi-", clean_vm_fi),
    ("eoppiva-", clean_eoppiva),
    ("forum-", clean_forum),
    ("digg-ett-", clean_pdf),
    ("digg-svenskt-", clean_pdf),
    ("lse-", clean_pdf),
]


def main() -> int:
    files = sorted(RAW.glob("*.md"))
    print(f"Cleaning {len(files)} files into {CLEAN}/")
    summary = []
    for f in files:
        text = f.read_text(encoding="utf-8")
        before = len(text)
        text = common_md_strip(text)
        for prefix, fn in RULES:
            if f.name.startswith(prefix):
                text = fn(text)
                break
        # Final collapse of blanks
        text = re.sub(r"\n{3,}", "\n\n", text).strip() + "\n"
        out = CLEAN / f.name
        out.write_text(text, encoding="utf-8")
        after = len(text)
        pct = (after - before) * 100 / before if before else 0
        summary.append((f.name, before, after, pct))

    print()
    print(f"{'FILE':50s} {'BEFORE':>8s} {'AFTER':>8s} {'CHANGE':>8s}")
    for name, before, after, pct in summary:
        print(f"{name:50s} {before:>8d} {after:>8d} {pct:>+7.1f}%")
    return 0


if __name__ == "__main__":
    sys.exit(main())
