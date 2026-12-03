import { formatAuthError, formatAuthStatus, formatLogin, formatLogout } from "../../src/auth/format.ts";
import { type AuthSession, OAUTH_REDIRECT_URI, type OAuthCallback } from "../../src/auth/nouns.ts";
import { authStatus } from "../../src/auth/queries.ts";
import {
  completeLogin,
  completeRefresh,
  logout,
  parseCallbackUrl,
  requireSession,
  resolveClientId,
  startLogin,
  validateCallback,
} from "../../src/auth/verbs.ts";
import { formatHttpError } from "../../src/http/format.ts";
import type { RawHttpResponse } from "../../src/http/nouns.ts";
import { classifyResponse, planRateLimitRetry } from "../../src/http/verbs.ts";
import { err, type OutputMode, ok, type Result } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";
import type { World } from "../world.ts";

type ParsedAuthArgs = {
  readonly format: OutputMode;
  readonly noBrowser: boolean;
  readonly clientIdFlag?: string;
};

function parseBoolFlag(token: string, flagName: string): Result<boolean, string> | undefined {
  const prefix = `--${flagName}`;
  if (token === prefix) return ok(true);
  if (!token.startsWith(`${prefix}=`)) return undefined;
  const value = token.slice(prefix.length + 1);
  if (value === "true") return ok(true);
  if (value === "false") return ok(false);
  return err(`[1/INVALID_ARGUMENT] Invalid value for ${prefix}: ${value}`);
}

function parseLoginArgs(args: readonly string[]): Result<ParsedAuthArgs, string> {
  let format: OutputMode = "json";
  let noBrowser = false;
  let clientIdFlag: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === undefined) continue;
    const textFlag = parseBoolFlag(token, "text");
    if (textFlag !== undefined) {
      if (!textFlag.ok) return textFlag;
      format = textFlag.value ? "text" : "json";
      continue;
    }
    const noBrowserFlag = parseBoolFlag(token, "no-browser");
    if (noBrowserFlag !== undefined) {
      if (!noBrowserFlag.ok) return noBrowserFlag;
      noBrowser = noBrowserFlag.value;
      continue;
    }
    if (token.startsWith("--client-id=")) {
      clientIdFlag = token.slice("--client-id=".length);
      continue;
    }
    if (token === "--client-id") {
      const next = args[i + 1];
      if (next === undefined || next.startsWith("--")) {
        clientIdFlag = "";
      } else {
        clientIdFlag = next;
        i += 1;
      }
      continue;
    }
    return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
  }

  return clientIdFlag === undefined ? ok({ format, noBrowser }) : ok({ format, noBrowser, clientIdFlag });
}

function parseFormatArgs(args: readonly string[]): Result<OutputMode, string> {
  let format: OutputMode = "json";
  for (const token of args) {
    const textFlag = parseBoolFlag(token, "text");
    if (textFlag !== undefined) {
      if (!textFlag.ok) return textFlag;
      format = textFlag.value ? "text" : "json";
      continue;
    }
    return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
  }
  return ok(format);
}

/** Domain command running PKCE `auth login` (local callback or headless `--no-browser`). */
export const authLogin: Command = {
  kind: "domain",
  usage: "auth-login [--client-id <id>] [--no-browser[=true|false]] [--text[=true|false]]",
  summary: "authenticate via OAuth 2.0 PKCE (local callback or --no-browser stdin paste) and persist Auth Session",
  run: async (args, world, emit) => {
    const parsedArgs = parseLoginArgs(args);
    if (!parsedArgs.ok) return err(parsedArgs.error);

    const savedConfig = await world.store.readClientConfig();
    const envClientId = world.store.readEnvClientId();
    const resolved = resolveClientId({
      ...(parsedArgs.value.clientIdFlag !== undefined ? { flag: parsedArgs.value.clientIdFlag } : {}),
      ...(envClientId !== undefined ? { env: envClientId } : {}),
      ...(savedConfig !== undefined ? { config: savedConfig } : {}),
    });
    if (!resolved.ok) return err(formatAuthError(resolved.error));

    const clientId = resolved.value;
    const { pkce, state } = await world.spotifyAccounts.generatePkce();
    const plan = startLogin(clientId, pkce, state);

    let callback: OAuthCallback;
    if (parsedArgs.value.noBrowser) {
      // D11 & D18: --no-browser prints authorize URL immediately, skips local server/browser, and reads stdin.
      emit(`notice: waiting_for_login ${plan.authorizeUrl}`);
      const rawLine = await world.terminal.readLine();
      if (!rawLine.ok) return err(formatAuthError(rawLine.error));

      const parsedUrl = parseCallbackUrl(rawLine.value);
      if (!parsedUrl.ok) return err(formatAuthError(parsedUrl.error));
      callback = parsedUrl.value;
    } else {
      const listener = await world.callbackServer.start(plan.state);
      if (!listener.ok) return err(formatAuthError(listener.error));

      // D11 & D18: print authorize URL immediately before launching browser or waiting for callback.
      emit(`notice: waiting_for_login ${plan.authorizeUrl}`);
      await world.browser.open(plan.authorizeUrl);

      const received = await listener.value.wait();
      if (!received.ok) return err(formatAuthError(received.error));
      callback = received.value;
    }

    const validated = validateCallback(callback, plan.state);
    if (!validated.ok) return err(formatAuthError(validated.error));

    const rawTokens = await world.spotifyAccounts.exchangeAuthCode({
      code: validated.value.code,
      redirectUri: OAUTH_REDIRECT_URI,
      clientId: plan.clientId,
      codeVerifier: plan.codeVerifier,
    });
    if (!rawTokens.ok) return err(formatAuthError(rawTokens.error));

    const completed = completeLogin(rawTokens.value, world.clock.now());
    if (!completed.ok) return err(formatAuthError(completed.error));

    // D20: persist Client Config alongside Auth Session only after token exchange succeeds.
    await world.store.writeClientConfig({ clientId });
    await world.store.writeSession(completed.value.session);

    return ok(formatLogin(completed.value.result, parsedArgs.value.format));
  },
};

/** Domain command running `auth status`. */
export const authStatusCmd: Command = {
  kind: "domain",
  usage: "auth-status [--text[=true|false]]",
  summary: "inspect Auth Status (not_logged_in, valid, expired, or corrupted)",
  run: async (args, world) => {
    const format = parseFormatArgs(args);
    if (!format.ok) return err(format.error);

    const sessionRead = await world.store.readSession();
    const status = authStatus(sessionRead, world.clock.now());
    return ok(formatAuthStatus(status, format.value));
  },
};

/** Domain command running idempotent `auth logout`. */
export const authLogout: Command = {
  kind: "domain",
  usage: "auth-logout [--text[=true|false]]",
  summary: "delete stored Auth Session while preserving Client Config",
  run: async (args, world) => {
    const format = parseFormatArgs(args);
    if (!format.ok) return err(format.error);

    await world.store.deleteSession();
    const result = logout();
    return ok(formatLogout(result, format.value));
  },
};

async function refreshAndPersist(session: AuthSession, world: World): Promise<Result<AuthSession, string>> {
  const savedConfig = await world.store.readClientConfig();
  const envClientId = world.store.readEnvClientId();
  const resolved = resolveClientId({
    ...(envClientId !== undefined ? { env: envClientId } : {}),
    ...(savedConfig !== undefined ? { config: savedConfig } : {}),
  });
  if (!resolved.ok) return err(formatAuthError(resolved.error));

  const rawRefresh = await world.spotifyAccounts.refreshAccessToken({
    refreshToken: session.refreshToken,
    clientId: resolved.value,
  });
  if (!rawRefresh.ok) return err(formatAuthError(rawRefresh.error));

  const completed = completeRefresh(rawRefresh.value, session, world.clock.now());
  if (!completed.ok) return err(formatAuthError(completed.error));

  // D15: persist updated Auth Session atomically once (no double write).
  await world.store.writeSession(completed.value);
  return ok(completed.value);
}

async function sendWith429Retry(
  accessToken: string,
  path: string,
  world: World,
  emit: (line: string) => void,
): Promise<Result<RawHttpResponse, string>> {
  for (let attempt = 1; ; attempt++) {
    const response = await world.spotifyApi.request(accessToken, path);
    if (!response.ok) return err(formatHttpError(response.error));

    if (response.value.status !== 429) {
      return ok(response.value);
    }

    const plan = planRateLimitRetry(attempt, response.value.retryAfter);
    if (plan.kind === "fail") {
      return err(formatHttpError(plan.error));
    }

    // D9 & D16: emit clean rate_limited notice without Error: prefix and advance simulated Clock.
    emit(`notice: rate_limited retry_after_ms=${plan.waitMs}`);
    world.clock.advance({ ms: plan.waitMs });
  }
}

/** Domain command executing an authenticated Spotify API request with refresh, 429 retry, and status mapping. */
export const apiRequest: Command = {
  kind: "domain",
  usage: "api-request <path>",
  summary: "send an authenticated Spotify API request with proactive/reactive refresh and HTTP resilience",
  run: async ([path], world, emit) => {
    if (path === undefined || !path.startsWith("/")) {
      return err("[1/INVALID_ARGUMENT] api-request requires a path starting with /");
    }

    const sessionRead = await world.store.readSession();
    const sessionResult = requireSession(sessionRead);
    if (!sessionResult.ok) return err(formatAuthError(sessionResult.error));

    let session = sessionResult.value;
    if (authStatus({ kind: "present", session }, world.clock.now()).status === "expired") {
      const refreshed = await refreshAndPersist(session, world);
      if (!refreshed.ok) return refreshed;
      session = refreshed.value;
    }

    let response = await sendWith429Retry(session.accessToken, path, world, emit);
    if (!response.ok) return response;

    // AU-8, D11 & D21: reactive refresh and single retry on HTTP 401 (independent of proactive refresh).
    if (response.value.status === 401) {
      const refreshed = await refreshAndPersist(session, world);
      if (!refreshed.ok) return refreshed;
      session = refreshed.value;

      response = await sendWith429Retry(session.accessToken, path, world, emit);
      if (!response.ok) return response;

      if (response.value.status === 401) {
        return err("[2/TOKEN_EXPIRED] Unauthorized (token may be expired)");
      }
    }

    const classified = classifyResponse(response.value.status, response.value.body, response.value.contentType, path);
    if (!classified.ok) return err(formatHttpError(classified.error));

    if (classified.value.kind === "empty") {
      return ok([`${response.value.status} empty`]);
    }

    return ok([`${response.value.status} ${JSON.stringify(classified.value.body)}`]);
  },
};
