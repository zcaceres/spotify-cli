import { err, ok } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";

/** World command for scripting Spotify Web API responses (status codes, Retry-After, timeouts, network errors). */
export const spotify: Command = {
  kind: "world",
  usage:
    "spotify next-status <status> [retry-after] | spotify next-timeout | spotify next-network-error | spotify calls",
  summary: "script Spotify Web API responses and inspect call count",
  run: async ([sub, arg1, arg2], world) => {
    switch (sub) {
      case "next-status": {
        const status = Number(arg1);
        if (!Number.isInteger(status) || status < 100 || status > 599) {
          return err(`not an HTTP status: "${arg1 ?? ""}"`);
        }
        if (arg2 !== undefined) {
          world.spotifyApi.queueStatus(status, arg2);
          return ok([`queued spotify status=${status} retry_after=${arg2}`]);
        }
        world.spotifyApi.queueStatus(status);
        return ok([`queued spotify status=${status}`]);
      }
      case "next-timeout":
        world.spotifyApi.queueTimeout();
        return ok(["queued spotify timeout"]);
      case "next-network-error":
        world.spotifyApi.queueNetworkError();
        return ok(["queued spotify network_error"]);
      case "calls":
        return ok([`api_calls=${world.spotifyApi.callCount()}`]);
      default:
        return err(`usage: ${spotify.usage}`);
    }
  },
};
