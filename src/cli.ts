#!/usr/bin/env bun

import { extractNoCacheFlag } from "./cache/verbs.ts";
import { commands, type ParsedArgs } from "./commands/index.js";
import { VERSION } from "./config.js";
import { argsError, ErrorCode } from "./errors.js";
import { formatCommandHelp, formatHelp, formatVersion } from "./formatters.js";
import { handleError, output, setOutputMode, setTextFormatter } from "./output.js";

/** Registered boolean CLI flags that never consume a following positional argument (D13, I7). */
const BOOLEAN_FLAGS = new Set([
  "help",
  "no-browser",
  "play",
  "public",
  "private",
  "collaborative",
  "no-collaborative",
  "clear",
]);

/** Collect subcommands for a given parent command prefix. */
function getSubcommands(parent: string): Record<string, string> {
  const prefix = `${parent} `;
  const subs: Record<string, string> = {};
  for (const [key, def] of commands) {
    if (key.startsWith(prefix)) {
      subs[key.slice(prefix.length)] = def.description;
    }
  }
  return subs;
}

/**
 * Strip global `--text[=true|false]` and `--no-cache[=true|false]` flags before `--` and return the cleaned argv
 * plus resolved flags (CA-6, D13, D47, I7).
 *
 * @param rawArgv - Full `process.argv` array.
 * @returns Cleaned argv, resolved `isTextMode`, and resolved `noCache`.
 * @throws `SpotifyCliError` with `INVALID_ARGUMENT` on invalid `--text=<value>` or `--no-cache=<value>`.
 */
export function extractGlobalFlags(rawArgv: readonly string[]): {
  argv: string[];
  isTextMode: boolean;
  noCache: boolean;
} {
  const noCacheParsed = extractNoCacheFlag(rawArgv);
  if (!noCacheParsed.ok) {
    throw argsError(noCacheParsed.error.message, ErrorCode.INVALID_ARGUMENT);
  }
  const tokens = noCacheParsed.value.args;
  const ddIdx = tokens.indexOf("--");
  const boundary = ddIdx === -1 ? tokens.length : ddIdx;
  const argv: string[] = [];
  let isTextMode = false;

  for (let i = 0; i < tokens.length; i++) {
    const arg = tokens[i];
    if (arg === undefined) continue;
    if (i < boundary && arg === "--text") {
      isTextMode = true;
      continue;
    }
    if (i < boundary && arg.startsWith("--text=")) {
      const value = arg.slice("--text=".length);
      if (value === "true") {
        isTextMode = true;
        continue;
      }
      if (value === "false") {
        isTextMode = false;
        continue;
      }
      throw argsError(`Invalid value for --text: ${value}`, ErrorCode.INVALID_ARGUMENT);
    }
    argv.push(arg);
  }

  return { argv, isTextMode, noCache: noCacheParsed.value.noCache };
}

/**
 * Parse CLI arguments into a resolved command name and structured positional/flag args (D13, I7).
 *
 * @param argv - Command-line arguments (with binary & script in positions 0 and 1).
 * @returns Resolved command name and {@link ParsedArgs}.
 * @throws `SpotifyCliError` with `MISSING_ARGUMENT` when no command is provided or `INVALID_ARGUMENT` on invalid `--<boolean-flag>=<value>`.
 */
export function parseArgs(argv: string[]): { command: string; args: ParsedArgs } {
  const raw = argv.slice(2);
  const first = raw[0];

  if (!first) {
    throw argsError("No command provided. Run `spotify help` to see available commands.", ErrorCode.MISSING_ARGUMENT);
  }

  // Match longest registered subcommand first (e.g. "player queue add", then "auth login", then "play")
  const second = raw[1];
  const third = raw[2];
  let command: string;
  let argStart: number;
  if (
    second &&
    !second.startsWith("-") &&
    third &&
    !third.startsWith("-") &&
    commands.has(`${first} ${second} ${third}`)
  ) {
    command = `${first} ${second} ${third}`;
    argStart = 3;
  } else if (second && !second.startsWith("-") && commands.has(`${first} ${second}`)) {
    command = `${first} ${second}`;
    argStart = 2;
  } else {
    command = first;
    argStart = 1;
  }

  const positional: string[] = [];
  const flags: Record<string, string> = {};
  const multiFlags: Record<string, string[]> = {};
  let restArePositional = false;

  for (let i = argStart; i < raw.length; i++) {
    const arg = raw[i];
    if (arg === undefined) continue;

    if (restArePositional) {
      positional.push(arg);
      continue;
    }

    if (arg === "--") {
      restArePositional = true;
      continue;
    }

    if (arg === "-h") {
      flags.help = "";
      continue;
    }

    if (arg.startsWith("--")) {
      let key: string;
      let value: string;
      const eqIdx = arg.indexOf("=");
      if (eqIdx !== -1) {
        key = arg.slice(2, eqIdx);
        value = arg.slice(eqIdx + 1);
        if (BOOLEAN_FLAGS.has(key) && value !== "true" && value !== "false") {
          throw argsError(`Invalid value for --${key}: ${value}`, ErrorCode.INVALID_ARGUMENT);
        }
      } else {
        key = arg.slice(2);
        if (BOOLEAN_FLAGS.has(key)) {
          value = "";
        } else {
          const next = raw[i + 1];
          // Consume the next token as the flag value unless it looks like another flag.
          // A single "-" followed by a digit (e.g. "-5") is a negative number, not a flag.
          const isNextFlag = next?.startsWith("-") && !/^-\d/.test(next);
          if (next !== undefined && !isNextFlag) {
            value = next;
            i++;
          } else {
            throw argsError(`--${key} requires a value`, ErrorCode.INVALID_ARGUMENT);
          }
        }
      }
      if (key in flags) {
        const existing = flags[key];
        if (!multiFlags[key] && existing !== undefined) multiFlags[key] = [existing];
        multiFlags[key]?.push(value);
      }
      flags[key] = value;
    } else {
      positional.push(arg);
    }
  }

  return { command, args: { positional, flags, multiFlags } };
}

function showHelp(): void {
  output({
    usage: "spotify <command> [args] [--flags]",
    commands: Object.fromEntries([...commands].map(([k, v]) => [k, v.description])),
  });
}

function showCommandHelp(command: string, cmd: { description: string; usage?: string }): void {
  const subcommands = getSubcommands(command);
  const result: Record<string, unknown> = {
    command,
    description: cmd.description,
    usage: cmd.usage ?? `spotify ${command}`,
  };
  if (Object.keys(subcommands).length > 0) {
    result.subcommands = subcommands;
  }
  output(result);
}

function hasTextModeFlag(rawArgv: readonly string[]): boolean {
  const ddIdx = rawArgv.indexOf("--");
  const boundary = ddIdx === -1 ? rawArgv.length : ddIdx;
  let text = false;
  for (let i = 0; i < boundary; i++) {
    const arg = rawArgv[i];
    if (arg === "--text" || arg === "--text=true") text = true;
    else if (arg === "--text=false") text = false;
  }
  return text;
}

async function main() {
  try {
    const { argv, isTextMode, noCache } = extractGlobalFlags(process.argv);
    if (isTextMode) setOutputMode("text");
    const { command, args } = parseArgs(argv);
    args.noCache = noCache;

    if (command === "--version" || command === "-V") {
      setTextFormatter(formatVersion);
      output({ version: VERSION });
      return;
    }

    if (command === "help" || command === "--help" || command === "-h") {
      setTextFormatter(formatHelp);
      showHelp();
      return;
    }

    const cmd = commands.get(command);

    if (!cmd) {
      // Check if this is a parent with subcommands (e.g. "auth" has "auth login", "auth status", "auth logout")
      const subs = getSubcommands(command);
      if (Object.keys(subs).length > 0) {
        const attempted = args.positional[0];
        if (attempted) {
          throw argsError(
            `Unknown subcommand: ${command} ${attempted}. Available: ${Object.keys(subs).join(", ")}`,
            ErrorCode.UNKNOWN_COMMAND,
          );
        }
        setTextFormatter(formatCommandHelp);
        output({
          command,
          usage: `spotify ${command} <subcommand>`,
          subcommands: subs,
        });
        return;
      }
      throw argsError(
        `Unknown command: ${command}. Run \`spotify help\` to see available commands.`,
        ErrorCode.UNKNOWN_COMMAND,
      );
    }

    if (args.flags.help === "false") {
      delete args.flags.help;
    } else if (args.flags.help !== undefined) {
      setTextFormatter(formatCommandHelp);
      showCommandHelp(command, cmd);
      return;
    }

    setTextFormatter(cmd.textFormat);
    await cmd.handler(args);
  } catch (err) {
    if (hasTextModeFlag(process.argv)) setOutputMode("text");
    handleError(err);
  }
}

if (import.meta.main) {
  main();
}
