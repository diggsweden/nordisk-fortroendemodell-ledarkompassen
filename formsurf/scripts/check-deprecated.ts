/**
 * Reports @deprecated usage (TS6385 / TS6387 / TS6391) across the project.
 *
 * `tsc --noEmit` does NOT emit these — they are *suggestion* diagnostics,
 * produced only by the TS language service (which is why the IDE flags them).
 * This script drives that same language service over every file in the program.
 *
 * Run: pnpm typecheck:deprecated
 */
import path from "node:path";
import ts from "typescript";

const projectDir = path.resolve(import.meta.dirname, "..");
const configPath = ts.findConfigFile(
  projectDir,
  ts.sys.fileExists,
  "tsconfig.json",
);
if (!configPath) {
  console.error("tsconfig.json not found");
  process.exit(1);
}

const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
const parsed = ts.parseJsonConfigFileContent(
  configFile.config,
  ts.sys,
  path.dirname(configPath),
);

// Snapshot-backed host so the language service can read every source file.
const files = new Map<string, number>(); // fileName -> version (static; single pass)
for (const f of parsed.fileNames) files.set(f, 0);

const host: ts.LanguageServiceHost = {
  getScriptFileNames: () => Array.from(files.keys()),
  getScriptVersion: (f) => String(files.get(f) ?? 0),
  getScriptSnapshot: (f) => {
    const text = ts.sys.readFile(f);
    return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
  },
  getCurrentDirectory: () => path.dirname(configPath),
  getCompilationSettings: () => parsed.options,
  getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
  fileExists: ts.sys.fileExists,
  readFile: ts.sys.readFile,
  readDirectory: ts.sys.readDirectory,
  directoryExists: ts.sys.directoryExists,
  getDirectories: ts.sys.getDirectories,
};

const service = ts.createLanguageService(host, ts.createDocumentRegistry());

// Generated / vendored dirs: kept in the program (src references .next route
// types) but never reported on — we don't care if their code uses deprecations.
const IGNORED = ["/.next/", "/node_modules/"];
const isIgnored = (f: string) => IGNORED.some((seg) => f.includes(seg));

let count = 0;
for (const fileName of files.keys()) {
  if (isIgnored(fileName)) continue;
  // getSuggestionDiagnostics is where deprecation lives; reportsDeprecated flags it.
  const diagnostics = service
    .getSuggestionDiagnostics(fileName)
    .filter((d) => d.reportsDeprecated);

  for (const d of diagnostics) {
    count++;
    // biome-ignore lint/style/noNonNullAssertion: chur bro
    const { line, character } = d.file!.getLineAndCharacterOfPosition(d.start!);
    const rel = path.relative(projectDir, fileName);
    const msg = ts.flattenDiagnosticMessageText(d.messageText, "\n");
    console.log(`${rel}:${line + 1}:${character + 1} - TS${d.code}: ${msg}`);
  }
}

console.log(`\n${count} deprecation${count === 1 ? "" : "s"} found.`);
// Warnings, not errors — always exit 0 so CI / the lint suite never breaks on
// deprecations. Set DEPRECATION_STRICT=1 to opt into failing (exit 1) instead.
process.exit(process.env.DEPRECATION_STRICT && count > 0 ? 1 : 0);
