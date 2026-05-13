#!/usr/bin/env python3
"""Promote cleaned files into the form's knowledge/ directory.

- Consolidates the 6 EIF chapters into one file
- Adds minimal frontmatter (title + source) to each file
- Uses client-named display titles
- Writes to formsurf/src/forms/hcg-self-assessment/knowledge/
"""
from __future__ import annotations

from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
CLEAN = REPO / "new-knowledge" / "clean"
KNOWLEDGE = REPO / "formsurf" / "src" / "forms" / "hcg-self-assessment" / "knowledge"

# (cleaned-file-basename, output-slug, client-display-title, source-url)
SOURCES = [
    # DIGG (SE)
    (
        "digg-ett-samhalle-i-forandring.md",
        "digg-strategic-priorities-2025-2030.md",
        "DIGG's proposal for strategic priorities in digitalization policy for 2025–2030",
        "https://www.digg.se/analys-och-uppfoljning/publikationer/publikationer/2024-10-31-ett-samhalle-i-forandring---underlag-till-regeringens-strategiska-prioriteringar",
    ),
    (
        "digg-svenskt-ramverk-digital-samverkan.md",
        "digg-swedish-framework-digital-collaboration.md",
        "Swedish Framework for Digital Collaboration",
        "https://www.digg.se/kunskap-och-stod/svenskt-ramverk-for-digital-samverkan",
    ),
    # EU
    (
        "eu-declaration.md",
        "eu-declaration-digital-rights.md",
        "European Declaration on Digital Rights and Principles for the Digital Decade",
        "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=oj:JOC_2023_023_R_0001",
    ),
    # Wikipedia
    (
        "wiki-hcd.md",
        "wikipedia-human-centered-design.md",
        "Human-Centered design",
        "https://en.wikipedia.org/wiki/Human-centered_design",
    ),
    # Forum Statskontoret (SE)
    (
        "forum-statskontoret-nyttorealisering.md",
        "forum-needs-driven-development-value-realization.md",
        "From Needs-Driven Development to Value Realization – An Overview",
        "https://forum.statskontoret.se/verksamhetsutveckling/effektivitet/goda-exempel/fran-behovsdriven-utveckling-till-nyttorealisering--en-oversikt/",
    ),
    # LSE
    (
        "lse-public-innovation.md",
        "lse-public-innovation-europes-cities.md",
        "Public Innovation: Building Capacity in Europe's City governments",
        "https://www.lse.ac.uk/Cities/publications/research-reports/public-innovation",
    ),
    # Valtiovarainministeriö (FI)
    (
        "vm-fi-deceased.md",
        "vm-fi-easing-deceased-affairs.md",
        "Easing the management of the affairs of a deceased relative",
        "https://vm.fi/en/easing-the-management-of-the-affairs-of-a-deceased-relative",
    ),
    # eOppiva (FI) — consolidated course
    (
        "eoppiva-course.md",
        "eoppiva-manniskocentrerad-utveckling.md",
        "Människocentrerad utvecklingsarbetet utförs med samarbetspartner och nätverk - Overview",
        "https://www.eoppiva.fi/kurssit/manniskocentrerad-utvecklingsarbetet-utfors-med-samarbetspartner-och-natverk/",
    ),
    # Digdir (NO) — 12 single pages
    (
        "digdir-innovasjon-design.md",
        "digdir-design.md",
        "Design | Digdir",
        "https://www.digdir.no/innovasjon/design/3075",
    ),
    (
        "digdir-innovasjon-dette-er-fremsyn-utforske-fremtiden-og-handle-na.md",
        "digdir-dette-er-fremsyn-utforske-fremtiden.md",
        "Dette er fremsyn: Utforske fremtiden og handle nå | Digdir",
        "https://www.digdir.no/innovasjon/dette-er-fremsyn-utforske-fremtiden-og-handle-na/3537",
    ),
    (
        "digdir-innovasjon-dette-er-fremsyn.md",
        "digdir-dette-er-fremsyn.md",
        "Dette er fremsyn | Digdir",
        "https://www.digdir.no/innovasjon/dette-er-fremsyn/6498",
    ),
    (
        "digdir-innovasjon-slik-jobber-du-med-fremsyn.md",
        "digdir-slik-jobber-du-med-fremsyn.md",
        "Slik jobber du med fremsyn | Digdir",
        "https://www.digdir.no/innovasjon/slik-jobber-du-med-fremsyn/3635",
    ),
    (
        "digdir-innovasjon-fremsyn-og-anticipatory-governance-internasjonalt.md",
        "digdir-fremsyn-anticipatory-governance-internasjonalt.md",
        "Fremsyn og anticipatory governance internasjonalt | Digdir",
        "https://www.digdir.no/innovasjon/fremsyn-og-anticipatory-governance-internasjonalt/3634",
    ),
    (
        "digdir-innovasjon-fremsyn-i-utvikling-av-sammenhengende-tjenester.md",
        "digdir-fremsyn-sammenhengende-tjenester.md",
        "Fremsyn i utvikling av sammenhengende tjenester | Digdir",
        "https://www.digdir.no/innovasjon/fremsyn-i-utvikling-av-sammenhengende-tjenester/3793",
    ),
    (
        "digdir-innovasjon-fremsyn-i-politikk-strategi-og-innovasjon.md",
        "digdir-fremsyn-politikk-strategi-innovasjon.md",
        "Fremsyn i politikk, strategi og innovasjon | Digdir",
        "https://www.digdir.no/innovasjon/fremsyn-i-politikk-strategi-og-innovasjon/3632",
    ),
    (
        "digdir-innovasjon-drivkraftanalyse.md",
        "digdir-drivkraftanalyse.md",
        "Drivkraftanalyse | Digdir",
        "https://www.digdir.no/innovasjon/drivkraftanalyse/3628",
    ),
    (
        "digdir-innovasjon-scenarioutviking.md",
        "digdir-scenarioutvikling.md",
        "Scenarioutvikling | Digdir",
        "https://www.digdir.no/innovasjon/scenarioutviking/3659",
    ),
    (
        "digdir-innovasjon-blindsonemetoden.md",
        "digdir-blindsonemetoden.md",
        "Blindsonemetoden | Digdir",
        "https://www.digdir.no/innovasjon/blindsonemetoden/3583",
    ),
    (
        "digdir-innovasjon-fremtidspersonas.md",
        "digdir-fremtidspersonas.md",
        "Fremtidspersonas | Digdir",
        "https://www.digdir.no/innovasjon/fremtidspersonas/3584",
    ),
    (
        "digdir-innovasjon-ordliste.md",
        "digdir-ordliste-fremsyn.md",
        "Ordliste | Digdir",
        "https://www.digdir.no/innovasjon/ordliste/3633",
    ),
]

# EIF — consolidate 6 chapter files into one
EIF_CHAPTERS = [
    ("eif-chapter1.md", "1. Introduction to the European Interoperability Framework"),
    ("eif-chapter2.md", "2. Underlying principles of European public services"),
    ("eif-3-interoperability-layers.md", "3. Interoperability layers"),
    ("eif-4-conceptual-model-integrated-public-services-provision.md", "4. The conceptual model for integrated public services provision"),
    ("eif-5-conclusion.md", "5. Conclusion"),
    ("eif-6-annex.md", "6. Annex"),
]
EIF_OUTPUT = "eif-european-interoperability-framework.md"
EIF_TITLE = "The European Interoperability Framework in detail"
EIF_SOURCE = "https://interoperable-europe.ec.europa.eu/collection/iopeu-monitoring/european-interoperability-framework-detail"


def yaml_str(s: str) -> str:
    """Safely quote a YAML scalar (handles : | etc)."""
    escaped = s.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def frontmatter(title: str, source: str) -> str:
    return f"---\ntitle: {yaml_str(title)}\nsource: {yaml_str(source)}\n---\n\n"


def consolidate_eif() -> str:
    """Build one EIF file from 6 chapter files."""
    parts = [f"# {EIF_TITLE}\n"]
    for fname, heading in EIF_CHAPTERS:
        path = CLEAN / fname
        text = path.read_text(encoding="utf-8")
        # Drop the chapter's own H1 (we'll insert our own) — find first ^# and remove that line
        lines = text.split("\n")
        out = []
        skipped_h1 = False
        for ln in lines:
            if not skipped_h1 and ln.startswith("# "):
                skipped_h1 = True
                continue
            out.append(ln)
        body = "\n".join(out).strip()
        parts.append(f"\n\n## {heading}\n\n{body}\n")
    return "\n".join(parts).strip() + "\n"


def main() -> None:
    KNOWLEDGE.mkdir(parents=True, exist_ok=True)

    written = 0
    skipped = 0

    # Standard sources
    for src_name, out_slug, title, source_url in SOURCES:
        src = CLEAN / src_name
        if not src.exists():
            print(f"  MISSING: {src_name}")
            skipped += 1
            continue
        body = src.read_text(encoding="utf-8").lstrip()
        # Drop the leading H1 if present (frontmatter will carry the title; keep the body H1 too for context)
        out_path = KNOWLEDGE / out_slug
        out_path.write_text(frontmatter(title, source_url) + body, encoding="utf-8")
        print(f"  WROTE  {out_slug:55s}  ({out_path.stat().st_size} bytes)")
        written += 1

    # EIF consolidated
    eif_body = consolidate_eif()
    eif_path = KNOWLEDGE / EIF_OUTPUT
    eif_path.write_text(frontmatter(EIF_TITLE, EIF_SOURCE) + eif_body, encoding="utf-8")
    print(f"  WROTE  {EIF_OUTPUT:55s}  ({eif_path.stat().st_size} bytes, consolidated 6 chapters)")
    written += 1

    print(f"\nTotal: {written} written, {skipped} skipped")
    print(f"Knowledge dir now contains {len(list(KNOWLEDGE.glob('*.md')))} markdown files")


if __name__ == "__main__":
    main()
