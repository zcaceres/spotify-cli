import { createInterface } from "node:readline/promises";
import type { ReadCallbackUrl } from "../../auth/ports.ts";
import { ok } from "../../shared/types.ts";

async function readFirstPipedLine(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk) : Buffer.from(chunk);
    chunks.push(buf);
    if (buf.includes(0x0a)) break;
  }
  const text = Buffer.concat(chunks).toString("utf8");
  const firstLine = text.split(/\r?\n/, 1)[0];
  return firstLine ?? "";
}

/**
 * Create a real terminal `stdin` line reader implementing {@link ReadCallbackUrl} for `--no-browser` login (D1, D11, D18).
 *
 * Prompts on `stderr` only when `stdin` is an interactive TTY; when piped (non-TTY), reads directly from `stdin`
 * without writing non-JSON text to `stderr`.
 *
 * @returns A {@link ReadCallbackUrl} port implementation.
 */
export function createRealTerminalReader(): ReadCallbackUrl {
  return async () => {
    if (!process.stdin.isTTY) {
      try {
        return ok(await readFirstPipedLine());
      } catch {
        return ok("");
      }
    }

    const rl = createInterface({ input: process.stdin, output: process.stderr });
    try {
      const line = await rl.question("Paste the redirected callback URL: ");
      return ok(line);
    } catch {
      return ok("");
    } finally {
      rl.close();
    }
  };
}
