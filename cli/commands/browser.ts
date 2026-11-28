import { err, ok } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";

/** World command for controlling and inspecting the OS browser launcher mock. */
export const browser: Command = {
  kind: "world",
  usage: "browser fail-next | browser inspect",
  summary: "control or inspect OS browser launches",
  run: async ([sub], world) => {
    switch (sub) {
      case "fail-next":
        world.browser.failNext();
        return ok(["next browser launch will fail"]);
      case "inspect":
        return ok([`opened=${world.browser.openedUrls().length}`]);
      default:
        return err(`usage: ${browser.usage}`);
    }
  },
};
