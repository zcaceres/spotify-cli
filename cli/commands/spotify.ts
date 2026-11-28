import { err, ok } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";

/** World command for scripting Spotify Web API responses (e.g. HTTP 401). */
export const spotify: Command = {
  kind: "world",
  usage: "spotify next-status <status>",
  summary: "queue the next HTTP status code from the Spotify Web API mock",
  run: async ([sub, arg1], world) => {
    switch (sub) {
      case "next-status": {
        const status = Number(arg1);
        if (!Number.isInteger(status) || status < 100 || status > 599) {
          return err(`not an HTTP status: "${arg1 ?? ""}"`);
        }
        world.spotifyApi.queueStatus(status);
        return ok([`queued spotify status=${status}`]);
      }
      default:
        return err(`usage: ${spotify.usage}`);
    }
  },
};
