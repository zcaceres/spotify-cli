import { err, ok } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";

/** World command for manipulating the in-memory `~/.spotify-cli/` store, batch files, and `SPOTIFY_CLIENT_ID` env. */
export const store: Command = {
  kind: "world",
  usage:
    "store inspect | store writes | store corrupt-tokens | store env-client-id <id|clear> | store write-file <path> <content...> | store write-bulk-uris <path> <count> | store remove-file <path> | store inspect-cache | store cache-io | store corrupt-cache | store cache-write-fail | store cache-delete-fail | store seed-cache-lru <count>",
  summary: "inspect or mutate the mock local store, cache.json, batch files, and SPOTIFY_CLIENT_ID env",
  run: async ([sub, value, ...rest], world) => {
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
      case "write-file": {
        if (value === undefined || rest.length === 0) return err(`usage: ${store.usage}`);
        const content = rest.join(" ").replaceAll("\\n", "\n");
        world.store.writeTextFile(value, content);
        return ok([`wrote file ${value}`]);
      }
      case "write-bulk-uris": {
        const count = Number(rest[0]);
        if (value === undefined || !Number.isInteger(count) || count < 1) return err(`usage: ${store.usage}`);
        const lines = Array.from({ length: count }, (_, i) => `spotify:track:bulk${String(i + 1).padStart(18, "0")}`);
        world.store.writeTextFile(value, `${lines.join("\n")}\n`);
        return ok([`wrote ${count} uris to ${value}`]);
      }
      case "remove-file": {
        if (value === undefined) return err(`usage: ${store.usage}`);
        world.store.removeTextFile(value);
        return ok([`removed file ${value}`]);
      }
      case "inspect-cache":
        return ok([world.store.inspectCache()]);
      case "cache-io":
        return ok([`reads=${world.store.cacheReadCount()} writes=${world.store.cacheWriteCount()}`]);
      case "corrupt-cache":
        world.store.corruptCache();
        return ok(["corrupted cache.json"]);
      case "cache-write-fail":
        world.store.failNextCacheWrite();
        return ok(["next cache write will fail"]);
      case "cache-delete-fail":
        world.store.failNextCacheDelete();
        return ok(["next cache delete will fail"]);
      case "seed-cache-lru": {
        const count = Number(value);
        if (!Number.isInteger(count) || count < 1) return err(`usage: ${store.usage}`);
        world.store.seedCacheLru(count, world.clock.now().getTime());
        return ok([`seeded ${count} cache entries`]);
      }
      default:
        return err(`usage: ${store.usage}`);
    }
  },
};
