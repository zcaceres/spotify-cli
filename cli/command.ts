import type { Result } from "../src/shared/types.ts";
import type { World } from "./world.ts";

/**
 * A harness command.
 *
 * - A **domain** command is something a user does or sees. It runs one of a context's verbs (`src/<context>/verbs.ts`)
 *   or queries (`src/<context>/queries.ts`) and is named as `REQUIREMENTS.md` → Terminology names it.
 * - A **world** command is something the outside world does, played by a mock: time passing, Spotify returning an error,
 *   an OAuth callback arriving.
 *
 * `run` returns the lines to print, or an error, which the session prints as `error: …`. Output has no blank lines and
 * no line starts with `#` or `>`, so a scenario can tell output from comments and commands.
 */
export type Command = {
  /** Whether this command drives domain behavior or an external system mock. */
  readonly kind: "domain" | "world";
  /** Usage string shown in `help`. */
  readonly usage: string;
  /** Short description shown in `help`. */
  readonly summary: string;
  /** Execute the command against the current harness {@link World}. */
  readonly run: (
    args: readonly string[],
    world: World,
    emit: (line: string) => void,
  ) => Promise<Result<readonly string[], string>>;
};
