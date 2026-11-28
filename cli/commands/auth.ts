import { formatAuthError, formatAuthStatus, formatLogin, formatLogout } from "../../src/auth/format.ts";
import { OAUTH_REDIRECT_URI, type OutputFormat } from "../../src/auth/nouns.ts";
import { authStatus } from "../../src/auth/queries.ts";
import { completeLogin, logout, resolveClientId, startLogin, validateCallback } from "../../src/auth/verbs.ts";
import { err, ok, type Result } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";

type ParsedAuthArgs = {
  readonly format: OutputFormat;
  readonly clientIdFlag?: string;
};

function parseTextFlag(token: string): Result<OutputFormat, string> | undefined {
  if (token === "--text") return ok("text");
  if (!token.startsWith("--text=")) return undefined;
  const value = token.slice("--text=".length);
  if (value === "true") return ok("text");
  if (value === "false") return ok("json");
  return err(`[1/INVALID_ARGUMENT] Invalid value for --text: ${value}`);
}

function parseLoginArgs(args: readonly string[]): Result<ParsedAuthArgs, string> {
  let format: OutputFormat = "json";
  let clientIdFlag: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === undefined) continue;
    const textFlag = parseTextFlag(token);
    if (textFlag !== undefined) {
      if (!textFlag.ok) return textFlag;
      format = textFlag.value;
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

  return clientIdFlag === undefined ? ok({ format }) : ok({ format, clientIdFlag });
}

function parseFormatArgs(args: readonly string[]): Result<OutputFormat, string> {
  let format: OutputFormat = "json";
  for (const token of args) {
    const textFlag = parseTextFlag(token);
    if (textFlag !== undefined) {
      if (!textFlag.ok) return textFlag;
      format = textFlag.value;
      continue;
    }
    return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
  }
  return ok(format);
}

/** Domain command running PKCE local-callback `auth login`. */
export const authLogin: Command = {
  kind: "domain",
  usage: "auth-login [--client-id <id>] [--text[=true|false]]",
  summary: "authenticate via OAuth 2.0 PKCE local callback and persist Auth Session",
  run: async (args, world) => {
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

    const listener = await world.callbackServer.start(plan.state);
    if (!listener.ok) return err(formatAuthError(listener.error));

    // D18: if OS browser launch fails, keep callback server alive so the user can open the URL manually.
    await world.browser.open(plan.authorizeUrl);

    const callback = await listener.value.wait();
    if (!callback.ok) return err(formatAuthError(callback.error));

    const validated = validateCallback(callback.value, plan.state);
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

    return ok([
      `notice: waiting_for_login ${plan.authorizeUrl}`,
      ...formatLogin(completed.value.result, parsedArgs.value.format),
    ]);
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
