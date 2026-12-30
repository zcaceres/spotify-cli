import type { AuthError, OAuthCallback } from "../../auth/nouns.ts";
import type { CallbackListener, StartCallbackServer } from "../../auth/ports.ts";
import { CALLBACK_PORT } from "../../config.ts";
import { err, ok, type Result } from "../../shared/types.ts";

/** Minimal stoppable HTTP server interface used by {@link RealCallbackServerOptions.serve}. */
export type StoppableServer = {
  /** Stop accepting new requests. */
  readonly stop: () => void;
};

/** Options for {@link createRealCallbackServer}. */
export type RealCallbackServerOptions = {
  /** Port to listen on (defaults to `8888`). */
  readonly port?: number;
  /** Callback wait timeout in milliseconds (defaults to `120_000`). */
  readonly timeoutMs?: number;
  /** Injectable server factory (defaults to `Bun.serve`). */
  readonly serve?: (config: { hostname: string; port: number; fetch: (req: Request) => Response }) => StoppableServer;
};

function html(message: string): string {
  return `<!DOCTYPE html><html><body><h2>${message}</h2></body></html>`;
}

function isAddrInUse(error: unknown): boolean {
  if (typeof error === "object" && error !== null && "code" in error && error.code === "EADDRINUSE") {
    return true;
  }
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes("EADDRINUSE") || msg.toLowerCase().includes("address already in use");
}

/**
 * Create a real local HTTP OAuth callback server implementing {@link StartCallbackServer} (D11).
 *
 * - Catches `EADDRINUSE` and returns `OAUTH_FAILED` suggesting `--no-browser`.
 * - Ignores non-`/callback` requests (`404`) and stray `/callback` requests missing `code`, `state`, and `error`
 *   without shutting down the server.
 * - Times out after 120 seconds (configurable for tests).
 *
 * @param options - Optional port, timeout, and injectable server factory.
 * @returns A {@link StartCallbackServer} port implementation.
 */
export function createRealCallbackServer(options: RealCallbackServerOptions = {}): StartCallbackServer {
  const port = options.port ?? CALLBACK_PORT;
  const timeoutMs = options.timeoutMs ?? 120_000;
  const serve = options.serve ?? ((config) => Bun.serve(config));

  return async (_expectedState): Promise<Result<CallbackListener, AuthError>> => {
    let settled = false;
    let resolveWait: ((result: Result<OAuthCallback, AuthError>) => void) | undefined;
    let pendingResult: Result<OAuthCallback, AuthError> | undefined;

    const finish = (
      result: Result<OAuthCallback, AuthError>,
      server: StoppableServer,
      timer: ReturnType<typeof setTimeout>,
    ) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      server.stop();
      if (resolveWait) {
        resolveWait(result);
      } else {
        pendingResult = result;
      }
    };

    let server: StoppableServer;
    let timer: ReturnType<typeof setTimeout>;

    try {
      server = serve({
        hostname: "127.0.0.1",
        port,
        fetch(req) {
          const url = new URL(req.url);
          if (url.pathname !== "/callback") {
            return new Response("Not found", { status: 404 });
          }

          const code = url.searchParams.get("code");
          const state = url.searchParams.get("state");
          const error = url.searchParams.get("error");

          // D11: stray /callback request with no OAuth parameters must not abort login.
          if (code === null && state === null && error === null) {
            return new Response(html("Waiting for Spotify authorization callback."), {
              status: 400,
              headers: { "Content-Type": "text/html" },
            });
          }

          const callback: OAuthCallback = {
            ...(code !== null ? { code } : {}),
            ...(state !== null ? { state } : {}),
            ...(error !== null ? { error } : {}),
          };

          finish(ok(callback), server, timer);

          if (error !== null) {
            return new Response(html("Authorization failed. You can close this tab."), {
              status: 400,
              headers: { "Content-Type": "text/html" },
            });
          }

          return new Response(html("Login received! You can close this tab."), {
            status: 200,
            headers: { "Content-Type": "text/html" },
          });
        },
      });
    } catch (error) {
      if (isAddrInUse(error)) {
        return err({
          exitCode: 2,
          code: "OAUTH_FAILED",
          message: `Callback port ${port} is already in use; retry with --no-browser`,
        });
      }
      return err({
        exitCode: 2,
        code: "OAUTH_FAILED",
        message: `Failed to start callback server: ${error instanceof Error ? error.message : String(error)}`,
      });
    }

    timer = setTimeout(() => {
      finish(
        err({
          exitCode: 2,
          code: "OAUTH_FAILED",
          message: "OAuth callback timed out after 120 seconds",
        }),
        server,
        timer,
      );
    }, timeoutMs);

    return ok({
      wait: () => {
        if (pendingResult !== undefined) {
          return Promise.resolve(pendingResult);
        }
        return new Promise((resolve) => {
          resolveWait = resolve;
        });
      },
    });
  };
}
