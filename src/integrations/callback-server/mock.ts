import type { AuthError, OAuthCallback } from "../../auth/nouns.ts";
import type { CallbackListener, StartCallbackServer } from "../../auth/ports.ts";
import { err, ok, type Result } from "../../shared/types.ts";

type QueuedEvent =
  | { readonly kind: "stray" }
  | { readonly kind: "callback"; readonly code: string; readonly state: string }
  | { readonly kind: "error"; readonly error: string }
  | { readonly kind: "timeout" };

/** In-memory mock of the local OAuth callback server (`127.0.0.1:8888/callback`). */
export type CallbackServerMock = {
  /** Bind the mock callback server and return a listener (or port-in-use error). */
  readonly start: StartCallbackServer;
  /** Queue a callback delivery (`state === "MATCH"` echoes the generated CSRF state). */
  readonly queueCallback: (code: string, state: string) => void;
  /** Queue a Spotify OAuth error callback (e.g. `access_denied`). */
  readonly queueError: (error: string) => void;
  /** Queue a stray request missing `code` and `state` ahead of the real callback. */
  readonly queueStray: () => void;
  /** Queue a 120-second callback timeout. */
  readonly queueTimeout: () => void;
  /** Make the next server bind fail with `EADDRINUSE`. */
  readonly failNextBindPortInUse: () => void;
  /** Number of times the local callback server bind was attempted. */
  readonly bindCount: () => number;
};

/**
 * Create an in-memory {@link CallbackServerMock}.
 *
 * @returns Fresh {@link CallbackServerMock}.
 */
export function createCallbackServerMock(): CallbackServerMock {
  const queue: QueuedEvent[] = [];
  let portInUseNext = false;
  let binds = 0;

  const start: StartCallbackServer = async (expectedState): Promise<Result<CallbackListener, AuthError>> => {
    binds += 1;
    if (portInUseNext) {
      portInUseNext = false;
      return err({
        exitCode: 2,
        code: "OAUTH_FAILED",
        message: "Callback port 8888 is already in use; retry with --no-browser",
      });
    }

    return ok({
      wait: async (): Promise<Result<OAuthCallback, AuthError>> => {
        while (queue.length > 0) {
          const event = queue.shift();
          if (event === undefined) break;
          switch (event.kind) {
            case "stray":
              // D11: ignore stray callback requests missing code/state and keep server listening.
              continue;
            case "callback":
              return ok({
                code: event.code,
                state: event.state === "MATCH" ? expectedState : event.state,
              });
            case "error":
              return ok({ error: event.error });
            case "timeout":
              return err({
                exitCode: 2,
                code: "OAUTH_FAILED",
                message: "OAuth callback timed out after 120 seconds",
              });
            default:
              return event satisfies never;
          }
        }
        return err({
          exitCode: 2,
          code: "OAUTH_FAILED",
          message: "OAuth callback timed out after 120 seconds",
        });
      },
    });
  };

  return {
    start,
    queueCallback: (code, state) => {
      queue.push({ kind: "callback", code, state });
    },
    queueError: (error) => {
      queue.push({ kind: "error", error });
    },
    queueStray: () => {
      queue.push({ kind: "stray" });
    },
    queueTimeout: () => {
      queue.push({ kind: "timeout" });
    },
    failNextBindPortInUse: () => {
      portInUseNext = true;
    },
    bindCount: () => binds,
  };
}
