import { formatAuthError, formatAuthStatus, formatLogin, formatLogout } from "../../src/auth/format.ts";
import { OAUTH_REDIRECT_URI, type OAuthCallback, type OutputFormat } from "../../src/auth/nouns.ts";
import { authStatus } from "../../src/auth/queries.ts";
import {
  completeLogin,
  logout,
  parseCallbackUrl,
  resolveClientId,
  startLogin,
  validateCallback,
} from "../../src/auth/verbs.ts";
import { err, ok, type Result } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";

type ParsedAuthArgs = {
  readonly format: OutputFormat;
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
  let format: OutputFormat = "json";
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

function parseFormatArgs(args: readonly string[]): Result<OutputFormat, string> {
  let format: OutputFormat = "json";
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

    let callback: OAuthCallback;
    if (parsedArgs.value.noBrowser) {
      // D11 & D18: --no-browser skips local callback server and OS browser launch, reading full redirect URL from stdin.
      const rawLine = await world.terminal.readLine();
      if (!rawLine.ok) return err(formatAuthError(rawLine.error));

      const parsedUrl = parseCallbackUrl(rawLine.value);
      if (!parsedUrl.ok) return err(formatAuthError(parsedUrl.error));
      callback = parsedUrl.value;
    } else {
      const listener = await world.callbackServer.start(plan.state);
      if (!listener.ok) return err(formatAuthError(listener.error));

      // D18: if OS browser launch fails, keep callback server alive so the user can open the URL manually.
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
