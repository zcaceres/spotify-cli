/**
 * Top-level `--help`, subcommand help, and `--version` `--text` CLI formatters (D1, D14).
 *
 * @module
 */

import { VERSION } from "../config.js";
import { type Rec, str } from "./shared.ts";

/**
 * Formats top-level `spotify --help` output in `--text` mode.
 *
 * @param data - Structured help object containing `usage` and `commands`.
 * @returns Human-readable command table.
 */
export function formatHelp(data: unknown): string {
  if (typeof data !== "object" || data === null) return str(data);
  const d = data as Rec;
  const lines: string[] = [];
  if (d.usage) lines.push(`Usage: ${d.usage}`);
  const cmds = d.commands as Rec | undefined;
  if (cmds) {
    lines.push("");
    lines.push("Commands:");
    const entries = Object.entries(cmds);
    const maxLen = Math.max(...entries.map(([k]) => k.length));
    for (const [name, desc] of entries) {
      lines.push(`  ${name.padEnd(maxLen + 2)}${desc}`);
    }
  }
  return lines.join("\n");
}

/**
 * Formats `spotify --version` output in `--text` mode (D14).
 *
 * @param data - Structured version payload.
 * @returns Formatted version string (`spotify-cli v<version>`).
 */
export function formatVersion(data: unknown): string {
  if (typeof data === "object" && data !== null && (data as Rec).version) {
    return `spotify-cli v${(data as Rec).version}`;
  }
  return `spotify-cli v${VERSION}`;
}

/**
 * Formats per-command `--help` / `-h` output in `--text` mode (D13).
 *
 * @param data - Structured command help payload containing `command`, `description`, `usage`, and optional `subcommands`.
 * @returns Human-readable command help text.
 */
export function formatCommandHelp(data: unknown): string {
  if (typeof data !== "object" || data === null) return str(data);
  const d = data as Rec;
  const lines: string[] = [];
  if (d.command) lines.push(str(d.command));
  if (d.description) lines.push(`  ${d.description}`);
  if (d.usage) lines.push(`  Usage: ${d.usage}`);
  const subs = d.subcommands as Rec | undefined;
  if (subs) {
    lines.push("  Subcommands:");
    for (const [name, desc] of Object.entries(subs)) {
      lines.push(`    ${name} - ${desc}`);
    }
  }
  return lines.join("\n");
}
