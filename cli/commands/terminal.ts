import { err, ok } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";

/** World command for queueing simulated `stdin` input (OAuth redirect URLs and `-` batch URIs). */
export const terminal: Command = {
  kind: "world",
  usage: "terminal paste <line...> | terminal stdin <content...>",
  summary: "queue stdin input for headless --no-browser login or batch - reads",
  run: async ([sub, ...rest], world) => {
    switch (sub) {
      case "paste": {
        if (rest.length === 0) return err(`usage: ${terminal.usage}`);
        world.terminal.queueLine(rest.join(" "));
        return ok(["queued stdin"]);
      }
      case "stdin": {
        if (rest.length === 0) return err(`usage: ${terminal.usage}`);
        world.terminal.queueStdin(rest.join(" ").replaceAll("\\n", "\n"));
        return ok(["queued stdin"]);
      }
      default:
        return err(`usage: ${terminal.usage}`);
    }
  },
};
