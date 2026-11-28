import { err, ok } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";

/** World command for controlling the OS browser launcher mock. */
export const browser: Command = {
  kind: "world",
  usage: "browser fail-next",
  summary: "make the next OS browser launch fail",
  run: async ([sub], world) => {
    switch (sub) {
      case "fail-next":
        world.browser.failNext();
        return ok(["next browser launch will fail"]);
      default:
        return err(`usage: ${browser.usage}`);
    }
  },
};
