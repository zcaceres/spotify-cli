import { describe, expect, it } from "bun:test";
import { createRealCallbackServer } from "./real.ts";

describe("createRealCallbackServer", () => {
  function setup(timeoutMs = 5_000) {
    let handler: ((req: Request) => Response) | undefined;
    let stopped = false;

    const start = createRealCallbackServer({
      port: 8888,
      timeoutMs,
      serve: (config) => {
        handler = config.fetch;
        return {
          stop: () => {
            stopped = true;
          },
        };
      },
    });

    const send = (pathAndQuery: string): Response => {
      if (!handler) throw new Error("handler not registered");
      return handler(new Request(`http://127.0.0.1:8888${pathAndQuery}`));
    };

    return { start, send, isStopped: () => stopped };
  }

  it("ignores non-/callback requests and stray /callback requests missing code/state/error, then resolves on real callback", async () => {
    const { start, send, isStopped } = setup();
    const listenerRes = await start("expected_state");
    expect(listenerRes.ok).toBe(true);
    if (!listenerRes.ok) return;

    const waitPromise = listenerRes.value.wait();

    expect(send("/favicon.ico").status).toBe(404);
    expect(isStopped()).toBe(false);

    // D11: stray /callback request with no code/state/error must NOT abort login
    expect(send("/callback").status).toBe(400);
    expect(isStopped()).toBe(false);

    const okRes = send("/callback?code=real_code&state=expected_state");
    expect(okRes.status).toBe(200);
    expect(isStopped()).toBe(true);

    expect(await waitPromise).toEqual({ ok: true, value: { code: "real_code", state: "expected_state" } });
  });

  it("returns OAuth error payload and stops server on Spotify error param", async () => {
    const { start, send, isStopped } = setup();
    const listenerRes = await start("expected_state");
    if (!listenerRes.ok) throw new Error("expected ok");

    const waitPromise = listenerRes.value.wait();
    const res = send("/callback?error=access_denied");
    expect(res.status).toBe(400);
    expect(isStopped()).toBe(true);
    expect(await waitPromise).toEqual({ ok: true, value: { error: "access_denied" } });
  });

  it("returns OAUTH_FAILED suggesting --no-browser when port 8888 is already in use", async () => {
    const start = createRealCallbackServer({
      port: 8888,
      serve: () => {
        const e = new Error("Address already in use");
        (e as NodeJS.ErrnoException).code = "EADDRINUSE";
        throw e;
      },
    });

    expect(await start("state_1")).toEqual({
      ok: false,
      error: {
        exitCode: 2,
        code: "OAUTH_FAILED",
        message: "Callback port 8888 is already in use; retry with --no-browser",
      },
    });
  });

  it("fails with OAUTH_FAILED and stops server when callback times out", async () => {
    const { start, isStopped } = setup(10);
    const listenerRes = await start("state_1");
    if (!listenerRes.ok) throw new Error("expected ok");

    const result = await listenerRes.value.wait();
    expect(isStopped()).toBe(true);
    expect(result).toEqual({
      ok: false,
      error: {
        exitCode: 2,
        code: "OAUTH_FAILED",
        message: "OAuth callback timed out after 120 seconds",
      },
    });
  });
});
