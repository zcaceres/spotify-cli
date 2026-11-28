import { err, ok } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";

/** World command for manipulating the in-memory `~/.spotify-cli/` store and `SPOTIFY_CLIENT_ID` env. */
export const store: Command = {
  kind: "world",
  usage: "store inspect | store writes | store corrupt-tokens | store env-client-id <id|clear>",
  summary: "inspect or mutate the mock local store and SPOTIFY_CLIENT_ID env",
  run: async ([sub, value], world) => {
    switch (sub) {
      case "inspect":
        return ok([world.store.inspect()]);
      case "writes":
        return ok([`session_writes=${world.store.writeCount()}`]);
      case "corrupt-tokens":
        world.store.corruptTokens();
        return ok(["tokens corrupted"]);
      case "env-client-id": {
        if (value === undefined) return err(`usage: ${store.usage}`);
        if (value === "clear") {
          world.store.setEnvClientId(undefined);
          return ok(["SPOTIFY_CLIENT_ID cleared"]);
        }
        world.store.setEnvClientId(value);
        return ok([`SPOTIFY_CLIENT_ID=${value}`]);
      }
      default:
        return err(`usage: ${store.usage}`);
    }
  },
};
