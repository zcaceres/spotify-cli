import { err, ok } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";

/** World command for queueing simulated `stdin` lines (e.g. pasted OAuth redirect URLs). */
export const terminal: Command = {
  kind: "world",
  usage: "terminal paste <line...>",
  summary: "queue a line of stdin input for headless --no-browser login",
  run: async ([sub, ...rest], world) => {
    switch (sub) {
      case "paste": {
        if (rest.length === 0) return err(`usage: ${terminal.usage}`);
        world.terminal.queueLine(rest.join(" "));
        return ok(["queued stdin"]);
      }
      default:
        return err(`usage: ${terminal.usage}`);
    }
  },
};
