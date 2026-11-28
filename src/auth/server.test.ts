import { describe, expect, test } from "bun:test";
import { SpotifyCliError } from "../errors.js";
import { startCallbackServer } from "./server.js";

function createTestServer(state: string) {
  let handler: ((req: Request) => Response) | undefined;
  let stopped = false;
  const captured: { result?: unknown; error?: unknown } = {};

  const promise = startCallbackServer(state, {
    port: 18888,
    serve: (config) => {
      handler = config.fetch;
      return {
        stop: () => {
          stopped = true;
        },
      };
    },
  })
    .then((r: unknown) => {
      captured.result = r;
    })
    .catch((e: unknown) => {
      captured.error = e;
    });

  const send = (pathAndQuery: string): Response => {
    if (stopped) {
      throw new Error("Server is stopped");
    }
    if (!handler) {
      throw new Error("Server handler not registered");
    }
    return handler(new Request(`http://127.0.0.1:18888${pathAndQuery}`));
  };

  return { promise, captured, send, isStopped: () => stopped };
}

describe("startCallbackServer", () => {
  test("returns authorization code on valid callback", async () => {
    const state = "test-state-123";
    const { promise, captured, send } = createTestServer(state);

    const res = send(`/callback?code=auth-code-abc&state=${state}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Login successful");

    await promise;
    expect(captured.result).toEqual({ code: "auth-code-abc", state });
  });

  test("rejects on state mismatch", async () => {
    const { promise, captured, send } = createTestServer("expected-state");

    const res = send("/callback?code=auth-code&state=wrong-state");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("State mismatch");

    await promise;
    expect(captured.error).toBeInstanceOf(SpotifyCliError);
    expect((captured.error as SpotifyCliError).message).toContain("State mismatch");
  });

  test("rejects when code parameter is missing", async () => {
    const state = "test-state";
    const { promise, captured, send } = createTestServer(state);

    const res = send(`/callback?state=${state}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Missing parameters");

    await promise;
    expect(captured.error).toBeInstanceOf(SpotifyCliError);
    expect((captured.error as SpotifyCliError).message).toContain("Missing code or state");
  });

  test("rejects when state parameter is missing", async () => {
    const { promise, captured, send } = createTestServer("test-state");

    const res = send("/callback?code=auth-code");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Missing parameters");

    await promise;
    expect(captured.error).toBeInstanceOf(SpotifyCliError);
    expect((captured.error as SpotifyCliError).message).toContain("Missing code or state");
  });

  test("rejects on Spotify error parameter", async () => {
    const { promise, captured, send } = createTestServer("test-state");

    const res = send("/callback?error=access_denied");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Authorization failed");

    await promise;
    expect(captured.error).toBeInstanceOf(SpotifyCliError);
    expect((captured.error as SpotifyCliError).message).toContain("OAuth error: access_denied");
  });

  test("returns 404 for non-callback paths", async () => {
    const state = "test-state";
    const { promise, captured, send, isStopped } = createTestServer(state);

    const res = send("/other-path");
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Not found");
    expect(isStopped()).toBe(false);

    send(`/callback?code=cleanup&state=${state}`);
    await promise;
    expect(captured.result).toEqual({ code: "cleanup", state });
  });

  test("server shuts down after valid callback", async () => {
    const state = "shutdown-test";
    const { promise, send, isStopped } = createTestServer(state);

    send(`/callback?code=auth-code&state=${state}`);
    await promise;
    expect(isStopped()).toBe(true);
    expect(() => send("/callback?code=x&state=x")).toThrow("Server is stopped");
  });

  test("server shuts down after error callback", async () => {
    const { promise, send, isStopped } = createTestServer("shutdown-error-test");

    send("/callback?error=access_denied");
    await promise;
    expect(isStopped()).toBe(true);
    expect(() => send("/callback?code=x&state=x")).toThrow("Server is stopped");
  });
});
