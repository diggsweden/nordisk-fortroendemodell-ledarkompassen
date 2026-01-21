#!/usr/bin/env npx tsx
/**
 * Sync agent configuration between .cursor/ and .claude/ directories.
 *
 * This script ensures commands are kept in sync between both tools.
 * Run with: pnpm run sync-agent-config (or npx tsx scripts/sync-agent-config.ts)
 *
 * Source of truth:
 * - Commands: .cursor/commands/ (synced TO .claude/commands/)
 * - Skills: .claude/skills/ (Cursor references these directly)
 * - Rules: .cursor/rules/ (shared by both tools)
 */

import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from "fs";
import { join } from "path";

const CURSOR_COMMANDS = ".cursor/commands";
const CLAUDE_COMMANDS = ".claude/commands";

function syncDirectory(source: string, dest: string, label: string): void {
  if (!existsSync(source)) {
    console.log(`⚠️  Source directory not found: ${source}`);
    return;
  }

  if (!existsSync(dest)) {
    mkdirSync(dest, { recursive: true });
    console.log(`📁 Created directory: ${dest}`);
  }

  const files = readdirSync(source);
  let synced = 0;

  for (const file of files) {
    const srcPath = join(source, file);
    const destPath = join(dest, file);

    if (statSync(srcPath).isFile() && file.endsWith(".md")) {
      cpSync(srcPath, destPath);
      console.log(`  ✓ ${file}`);
      synced++;
    }
  }

  console.log(`\n${label}: ${synced} files synced`);
}

function main(): void {
  console.log("🔄 Syncing agent configuration...\n");
  console.log("Commands (.cursor/commands/ → .claude/commands/):");

  syncDirectory(CURSOR_COMMANDS, CLAUDE_COMMANDS, "Commands");

  console.log("\n✅ Agent config sync complete.");
  console.log("\nNote: Skills live in .claude/skills/ (Cursor references them directly)");
  console.log("      Rules live in .cursor/rules/ (shared by both tools)");
}

main();
