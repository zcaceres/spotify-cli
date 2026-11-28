import { err, ok } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";

/** World command for scripting local OAuth callback server and Spotify Accounts exchange events. */
export const oauth: Command = {
  kind: "world",
  usage:
    "oauth callback <code> <state|MATCH> | oauth callback-error <err> | oauth callback-stray | oauth callback-timeout | oauth port-in-use | oauth inspect | oauth exchange-fail <status> | oauth exchange-network-fail | oauth refresh-omit <refresh_token|scope> | oauth refresh-fail <status>",
  summary: "script OAuth callback deliveries, inspect binds, and trigger exchange/refresh behaviors",
  run: async ([sub, arg1, arg2], world) => {
    switch (sub) {
      case "callback": {
        if (arg1 === undefined || arg2 === undefined) return err(`usage: ${oauth.usage}`);
        world.callbackServer.queueCallback(arg1, arg2);
        return ok([`queued callback code=${arg1} state=${arg2}`]);
      }
      case "callback-error": {
        if (arg1 === undefined) return err(`usage: ${oauth.usage}`);
        world.callbackServer.queueError(arg1);
        return ok([`queued callback error=${arg1}`]);
      }
      case "callback-stray":
        world.callbackServer.queueStray();
        return ok(["queued stray callback"]);
      case "callback-timeout":
        world.callbackServer.queueTimeout();
        return ok(["next callback will time out"]);
      case "port-in-use":
        world.callbackServer.failNextBindPortInUse();
        return ok(["next callback bind will fail with EADDRINUSE"]);
      case "inspect":
        return ok([`binds=${world.callbackServer.bindCount()}`]);
      case "exchange-fail": {
        const status = Number(arg1);
        if (!Number.isInteger(status) || status < 400) return err(`not an HTTP error status: "${arg1 ?? ""}"`);
        world.spotifyAccounts.failNextExchangeHttp(status);
        return ok([`next token exchange will fail with HTTP ${status}`]);
      }
      case "exchange-network-fail":
        world.spotifyAccounts.failNextExchangeNetwork();
        return ok(["next token exchange will fail with network error"]);
      case "refresh-omit": {
        if (arg1 !== "refresh_token" && arg1 !== "scope") return err(`usage: ${oauth.usage}`);
        world.spotifyAccounts.omitNextRefreshField(arg1);
        return ok([`next refresh will omit ${arg1}`]);
      }
      case "refresh-fail": {
        const status = Number(arg1);
        if (!Number.isInteger(status) || status < 400) return err(`not an HTTP error status: "${arg1 ?? ""}"`);
        world.spotifyAccounts.failNextRefreshHttp(status);
        return ok([`next token refresh will fail with HTTP ${status}`]);
      }
      default:
        return err(`usage: ${oauth.usage}`);
    }
  },
};
