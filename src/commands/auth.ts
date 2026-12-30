/**
 * CLI command handlers for authentication (`auth login`, `auth status`, `auth logout`).
 *
 * Delegates all domain rules to `src/auth/` verbs and queries and wires real OS/disk/network adapters at the edge.
 *
 * @module
 */

import { type AuthError, OAUTH_REDIRECT_URI, type OAuthCallback } from "../auth/nouns.ts";
import type {
  DeleteSession,
  ExchangeAuthCode,
  GeneratePkce,
  Now,
  OpenBrowser,
  ReadCallbackUrl,
  ReadClientConfig,
  ReadEnvClientId,
  ReadSession,
  StartCallbackServer,
  WriteClientConfig,
  WriteSession,
} from "../auth/ports.ts";
import { authStatus } from "../auth/queries.ts";
import {
  completeLogin,
  logout,
  parseCallbackUrl,
  resolveClientId,
  startLogin,
  validateCallback,
} from "../auth/verbs.ts";
import { type ExitCode, SpotifyCliError } from "../errors.js";
import { createRealBrowserOpener } from "../integrations/browser/real.ts";
import { createRealCallbackServer } from "../integrations/callback-server/real.ts";
import { createRealLocalStore } from "../integrations/local-store/real.ts";
import { createRealSpotifyAccounts } from "../integrations/spotify-accounts/real.ts";
import { createRealTerminalReader } from "../integrations/terminal/real.ts";
import { logNotice, output } from "../output.js";
import type { CommandHandler } from "./index.js";
import { parseBooleanFlag, rejectExtraPositionals, rejectUnsupportedFlags } from "./shared.ts";

/** Dependencies injected into {@link createAuthCommands}. */
export type AuthCommandDeps = {
  /** Read persisted Auth Session. */
  readonly readSession: ReadSession;
  /** Write persisted Auth Session atomically (`0o600`). */
  readonly writeSession: WriteSession;
  /** Delete persisted Auth Session idempotently. */
  readonly deleteSession: DeleteSession;
  /** Read persisted Client Config. */
  readonly readClientConfig: ReadClientConfig;
  /** Write persisted Client Config atomically (`0o600`). */
  readonly writeClientConfig: WriteClientConfig;
  /** Read `SPOTIFY_CLIENT_ID` from environment. */
  readonly readEnvClientId: ReadEnvClientId;
  /** Generate PKCE verifier/challenge and CSRF state. */
  readonly generatePkce: GeneratePkce;
  /** Open authorize URL in OS browser. */
  readonly openBrowser: OpenBrowser;
  /** Bind local OAuth callback server (`127.0.0.1:8888/callback`). */
  readonly startCallbackServer: StartCallbackServer;
  /** Read pasted callback redirect URL from `stdin` (`--no-browser`). */
  readonly readCallbackUrl: ReadCallbackUrl;
  /** Exchange OAuth authorization code at Spotify Accounts. */
  readonly exchangeAuthCode: ExchangeAuthCode;
  /** Clock port returning current `Date`. */
  readonly now: Now;
  /** Emit structured output to `stdout`. */
  readonly writeOutput: (data: unknown) => void;
  /** Emit clean operational notice to `stderr`. */
  readonly writeNotice: (event: string, details?: Record<string, unknown>) => void;
};

function toCliError(error: AuthError): SpotifyCliError {
  const exitCode: ExitCode = error.exitCode;
  return new SpotifyCliError(error.message, exitCode, { code: error.code });
}

/**
 * Create the canonical `auth login`, `auth logout`, and `auth status` CLI command handlers backed by injected ports.
 *
 * @param deps - Port implementations (real adapters in production, mocks in tests).
 * @returns Command handlers for `auth login`, `auth logout`, and `auth status`.
 */
export function createAuthCommands(deps: AuthCommandDeps): {
  readonly loginCommand: CommandHandler;
  readonly logoutCommand: CommandHandler;
  readonly authStatusCommand: CommandHandler;
} {
  const loginCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["client-id", "no-browser"]));
    rejectExtraPositionals(args.positional, 0);
    const clientIdFlag = args.flags["client-id"];
    const noBrowser = parseBooleanFlag("no-browser", args.flags["no-browser"]);

    const savedConfig = await deps.readClientConfig();
    const envClientId = deps.readEnvClientId();
    const resolved = resolveClientId({
      ...(clientIdFlag !== undefined ? { flag: clientIdFlag } : {}),
      ...(envClientId !== undefined ? { env: envClientId } : {}),
      ...(savedConfig !== undefined ? { config: savedConfig } : {}),
    });
    if (!resolved.ok) throw toCliError(resolved.error);

    const clientId = resolved.value;
    const { pkce, state } = await deps.generatePkce();
    const plan = startLogin(clientId, pkce, state);

    let callback: OAuthCallback;
    if (noBrowser) {
      deps.writeNotice("waiting_for_login", { url: plan.authorizeUrl });
      const rawLine = await deps.readCallbackUrl();
      if (!rawLine.ok) throw toCliError(rawLine.error);

      const parsedUrl = parseCallbackUrl(rawLine.value);
      if (!parsedUrl.ok) throw toCliError(parsedUrl.error);
      callback = parsedUrl.value;
    } else {
      const listener = await deps.startCallbackServer(plan.state);
      if (!listener.ok) throw toCliError(listener.error);

      deps.writeNotice("waiting_for_login", { url: plan.authorizeUrl });
      // D11: keep callback server alive even if OS browser launch fails.
      await deps.openBrowser(plan.authorizeUrl);

      const received = await listener.value.wait();
      if (!received.ok) throw toCliError(received.error);
      callback = received.value;
    }

    const validated = validateCallback(callback, plan.state);
    if (!validated.ok) throw toCliError(validated.error);

    const rawTokens = await deps.exchangeAuthCode({
      code: validated.value.code,
      redirectUri: OAUTH_REDIRECT_URI,
      clientId: plan.clientId,
      codeVerifier: plan.codeVerifier,
    });
    if (!rawTokens.ok) throw toCliError(rawTokens.error);

    const completed = completeLogin(rawTokens.value, deps.now());
    if (!completed.ok) throw toCliError(completed.error);

    // I6: persist Client Config alongside Auth Session only after token exchange succeeds.
    await deps.writeClientConfig({ clientId });
    await deps.writeSession(completed.value.session);

    deps.writeOutput(completed.value.result);
  };

  const logoutCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set());
    rejectExtraPositionals(args.positional, 0);
    await deps.deleteSession();
    deps.writeOutput(logout());
  };

  const authStatusCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set());
    rejectExtraPositionals(args.positional, 0);
    const sessionRead = await deps.readSession();
    deps.writeOutput(authStatus(sessionRead, deps.now()));
  };

  return { loginCommand, logoutCommand, authStatusCommand };
}

function createDefaultAuthCommands() {
  const store = createRealLocalStore();
  const accounts = createRealSpotifyAccounts();
  return createAuthCommands({
    readSession: store.readSession,
    writeSession: store.writeSession,
    deleteSession: store.deleteSession,
    readClientConfig: store.readClientConfig,
    writeClientConfig: store.writeClientConfig,
    readEnvClientId: store.readEnvClientId,
    generatePkce: accounts.generatePkce,
    openBrowser: createRealBrowserOpener(),
    startCallbackServer: createRealCallbackServer(),
    readCallbackUrl: createRealTerminalReader(),
    exchangeAuthCode: accounts.exchangeAuthCode,
    now: () => new Date(),
    writeOutput: output,
    writeNotice: logNotice,
  });
}

const defaultHandlers = createDefaultAuthCommands();

/**
 * Handles `spotify auth login [--client-id <id>] [--no-browser]`.
 */
export const loginCommand: CommandHandler = defaultHandlers.loginCommand;

/**
 * Handles `spotify auth logout`.
 */
export const logoutCommand: CommandHandler = defaultHandlers.logoutCommand;

/**
 * Handles `spotify auth status`.
 */
export const authStatusCommand: CommandHandler = defaultHandlers.authStatusCommand;
