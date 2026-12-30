/**
 * Shared imperative-shell CLI argument validation and batch-input helpers used across `src/commands/`.
 *
 * @module
 */

import { argsError, ErrorCode } from "../errors.js";

/**
 * Reject any CLI flag key not present in `allowed` with `ExitCode.ARGS` and `INVALID_ARGUMENT` (D13).
 *
 * @param flags - Parsed CLI flag map.
 * @param allowed - Set of permitted flag names (without leading `--`).
 */
export function rejectUnsupportedFlags(flags: Record<string, string>, allowed: ReadonlySet<string>): void {
  for (const key of Object.keys(flags)) {
    if (!allowed.has(key)) {
      throw argsError(`Unknown argument: --${key}`, ErrorCode.INVALID_ARGUMENT);
    }
  }
}

/**
 * Reject any positional argument beyond `maxCount` with `ExitCode.ARGS` and `INVALID_ARGUMENT` (D13).
 *
 * @param positional - Parsed positional arguments.
 * @param maxCount - Maximum allowed number of positional arguments.
 */
export function rejectExtraPositionals(positional: readonly string[], maxCount: number): void {
  const extra = positional[maxCount];
  if (extra !== undefined) {
    throw argsError(`Unexpected argument: ${extra}`, ErrorCode.INVALID_ARGUMENT);
  }
}

/**
 * Parse a CLI boolean flag value (`undefined` | `""` | `"true"` | `"false"`), rejecting any other value (D13, I7).
 *
 * @param name - Flag name without `--` prefix (used in error messages).
 * @param raw - Raw string value from `ParsedArgs.flags`.
 * @returns Parsed boolean value.
 */
export function parseBooleanFlag(name: string, raw: string | undefined): boolean {
  if (raw === undefined || raw === "false") return false;
  if (raw === "" || raw === "true") return true;
  throw argsError(`Invalid value for --${name}: ${raw}`, ErrorCode.INVALID_ARGUMENT);
}

/** Options for {@link expandBatchInputs}. */
export interface ExpandBatchInputsOptions {
  /** UTF-8 file reader for `--uris-file`. */
  readonly readFile: (path: string) => string;
  /** UTF-8 stdin reader for `-`. */
  readonly readStdin: () => string;
  /** Pure line parser stripping blanks and `#` comments. */
  readonly parseLines: (content: string) => readonly string[];
  /** Error message surfaced when reading stdin fails. */
  readonly stdinErrorMessage: string;
}

/**
 * Expand positional item tokens together with `-` (stdin, read at most once) and `--uris-file <path>` (D10, D13).
 *
 * @param positionals - Positional item tokens (may contain `"-"` for stdin).
 * @param urisFile - Optional path supplied via `--uris-file`.
 * @param options - File/stdin readers, line parser, and stdin failure message.
 * @returns Flattened list of raw item reference strings in input order.
 */
export function expandBatchInputs(
  positionals: readonly string[],
  urisFile: string | undefined,
  options: ExpandBatchInputsOptions,
): readonly string[] {
  const collected: string[] = [];
  let stdinConsumed = false;

  for (const token of positionals) {
    if (token === "-") {
      if (!stdinConsumed) {
        stdinConsumed = true;
        let stdinText: string;
        try {
          stdinText = options.readStdin();
        } catch {
          throw argsError(options.stdinErrorMessage, ErrorCode.INVALID_ARGUMENT);
        }
        collected.push(...options.parseLines(stdinText));
      }
      continue;
    }
    collected.push(token);
  }

  if (urisFile !== undefined) {
    let content: string;
    try {
      content = options.readFile(urisFile);
    } catch {
      throw argsError(`Cannot read --uris-file: ${urisFile}`, ErrorCode.INVALID_ARGUMENT);
    }
    collected.push(...options.parseLines(content));
  }

  return collected;
}
