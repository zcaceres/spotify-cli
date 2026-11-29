import type { Command } from "../command.ts";
import { apiRequest, authLogin, authLogout, authStatusCmd } from "./auth.ts";
import { browser } from "./browser.ts";
import { clock } from "./clock.ts";
import { oauth } from "./oauth.ts";
import {
  devicesCmd,
  nextCmd,
  nowCmd,
  pauseCmd,
  playerStateCmd,
  prevCmd,
  queueCmd,
  recentCmd,
  repeatCmd,
  seekCmd,
  shuffleCmd,
  transferCmd,
  volumeCmd,
} from "./playback.ts";
import { spotify } from "./spotify.ts";
import { store } from "./store.ts";
import { terminal } from "./terminal.ts";

/**
 * Every harness command, by the name you type. Each context's domain commands live in `./<context>.ts`, and each
 * external system's world commands in `./<system>.ts`. `help` and `reset` belong to the session.
 */
export const commands: Readonly<Record<string, Command>> = {
  "api-request": apiRequest,
  "auth-login": authLogin,
  "auth-status": authStatusCmd,
  "auth-logout": authLogout,
  browser,
  clock,
  devices: devicesCmd,
  next: nextCmd,
  now: nowCmd,
  oauth,
  pause: pauseCmd,
  "player-state": playerStateCmd,
  prev: prevCmd,
  queue: queueCmd,
  recent: recentCmd,
  repeat: repeatCmd,
  seek: seekCmd,
  shuffle: shuffleCmd,
  spotify,
  store,
  terminal,
  transfer: transferCmd,
  volume: volumeCmd,
};
