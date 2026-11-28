import type { ReadCallbackUrl } from "../../auth/ports.ts";
import { ok } from "../../shared/types.ts";

/** In-memory mock of terminal `stdin` input for headless `--no-browser` login. */
export type TerminalMock = {
  /** Queue a line of `stdin` text to be read by the next command. */
  readonly queueLine: (line: string) => void;
  /** Read the next queued line from `stdin` (returns empty string if nothing is queued). */
  readonly readLine: ReadCallbackUrl;
};

/**
 * Create an in-memory {@link TerminalMock}.
 *
 * @returns Fresh {@link TerminalMock}.
 */
export function createTerminalMock(): TerminalMock {
  const lines: string[] = [];

  return {
    queueLine: (line) => {
      lines.push(line);
    },
    readLine: async () => ok(lines.shift() ?? ""),
  };
}
