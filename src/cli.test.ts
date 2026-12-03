import { describe, expect, test } from "bun:test";
import pkg from "../package.json";
import { extractGlobalFlags, parseArgs } from "./cli.js";
import { VERSION } from "./config.js";

/** Helper: build a fake argv array as if invoked as `bun cli.ts ...args`. */
function argv(...args: string[]) {
  return ["bun", "cli.ts", ...args];
}

// --- subcommand resolution ---

describe("subcommand resolution", () => {
  test("resolves a two-word subcommand", () => {
    const result = parseArgs(argv("playlist", "create", "My Playlist"));
    expect(result.command).toBe("playlist create");
    expect(result.args.positional).toEqual(["My Playlist"]);
  });

  test("resolves single-word command when no subcommand matches", () => {
    const result = parseArgs(argv("playlist", "abc123"));
    expect(result.command).toBe("playlist");
    expect(result.args.positional).toEqual(["abc123"]);
  });

  test("resolves queue add subcommand", () => {
    const result = parseArgs(argv("queue", "add", "spotify:track:123"));
    expect(result.command).toBe("queue add");
    expect(result.args.positional).toEqual(["spotify:track:123"]);
  });

  test("resolves queue without subcommand", () => {
    const result = parseArgs(argv("queue"));
    expect(result.command).toBe("queue");
    expect(result.args.positional).toEqual([]);
  });

  test("resolves auth login, auth logout, and auth status subcommands (D4, D6)", () => {
    expect(parseArgs(argv("auth", "login", "--no-browser", "--client-id", "abc"))).toEqual({
      command: "auth login",
      args: { positional: [], flags: { "no-browser": "", "client-id": "abc" }, multiFlags: {} },
    });
    expect(parseArgs(argv("auth", "logout")).command).toBe("auth logout");
    expect(parseArgs(argv("auth", "status")).command).toBe("auth status");
  });

  test("boolean flags never swallow following positional arguments (D13, I7)", () => {
    const createRes = parseArgs(argv("playlist", "create", "--public", "My Playlist"));
    expect(createRes.command).toBe("playlist create");
    expect(createRes.args.flags.public).toBe("");
    expect(createRes.args.positional).toEqual(["My Playlist"]);

    const transferRes = parseArgs(argv("transfer", "--play", "dev123"));
    expect(transferRes.command).toBe("transfer");
    expect(transferRes.args.flags.play).toBe("");
    expect(transferRes.args.positional).toEqual(["dev123"]);
  });

  test("supports -h on subcommands (D13)", () => {
    const res = parseArgs(argv("auth", "login", "-h"));
    expect(res.command).toBe("auth login");
    expect(res.args.flags.help).toBe("");
  });

  test("resolves track save subcommand", () => {
    const result = parseArgs(argv("track", "save", "id1", "id2"));
    expect(result.command).toBe("track save");
    expect(result.args.positional).toEqual(["id1", "id2"]);
  });

  test("resolves track remove subcommand", () => {
    const result = parseArgs(argv("track", "remove", "id1"));
    expect(result.command).toBe("track remove");
    expect(result.args.positional).toEqual(["id1"]);
  });

  test("resolves track saved subcommand", () => {
    const result = parseArgs(argv("track", "saved"));
    expect(result.command).toBe("track saved");
    expect(result.args.positional).toEqual([]);
  });

  test("resolves track features subcommand", () => {
    const result = parseArgs(argv("track", "features", "abc123"));
    expect(result.command).toBe("track features");
    expect(result.args.positional).toEqual(["abc123"]);
  });

  test("resolves track recommendations subcommand", () => {
    const result = parseArgs(argv("track", "recommendations", "--seed-tracks", "id1"));
    expect(result.command).toBe("track recommendations");
    expect(result.args.flags["seed-tracks"]).toBe("id1");
  });

  test("resolves album tracks subcommand", () => {
    const result = parseArgs(argv("album", "tracks", "abc123"));
    expect(result.command).toBe("album tracks");
    expect(result.args.positional).toEqual(["abc123"]);
  });

  test("resolves album saved subcommand", () => {
    const result = parseArgs(argv("album", "saved", "--limit", "10"));
    expect(result.command).toBe("album saved");
    expect(result.args.flags.limit).toBe("10");
  });

  test("resolves album save subcommand", () => {
    const result = parseArgs(argv("album", "save", "id1"));
    expect(result.command).toBe("album save");
    expect(result.args.positional).toEqual(["id1"]);
  });

  test("resolves album remove subcommand", () => {
    const result = parseArgs(argv("album", "remove", "id1"));
    expect(result.command).toBe("album remove");
    expect(result.args.positional).toEqual(["id1"]);
  });

  test("resolves playlist list subcommand", () => {
    const result = parseArgs(argv("playlist", "list"));
    expect(result.command).toBe("playlist list");
    expect(result.args.positional).toEqual([]);
  });

  test("resolves playlist items and playlist replace subcommands (D3, D4, D6, D35)", () => {
    const itemsRes = parseArgs(argv("playlist", "items", "abc123"));
    expect(itemsRes.command).toBe("playlist items");
    expect(itemsRes.args.positional).toEqual(["abc123"]);

    const replaceRes = parseArgs(argv("playlist", "replace", "--clear", "abc123"));
    expect(replaceRes.command).toBe("playlist replace");
    expect(replaceRes.args.flags.clear).toBe("");
    expect(replaceRes.args.positional).toEqual(["abc123"]);
  });

  test("resolves playlist add subcommand", () => {
    const result = parseArgs(argv("playlist", "add", "abc123", "spotify:track:aaa"));
    expect(result.command).toBe("playlist add");
    expect(result.args.positional).toEqual(["abc123", "spotify:track:aaa"]);
  });

  test("resolves playlist remove subcommand", () => {
    const result = parseArgs(argv("playlist", "remove", "abc123", "--match", "foo"));
    expect(result.command).toBe("playlist remove");
    expect(result.args.positional).toEqual(["abc123"]);
    expect(result.args.flags.match).toBe("foo");
  });

  test("does not treat flag as subcommand", () => {
    const result = parseArgs(argv("playlist", "--help"));
    expect(result.command).toBe("playlist");
    expect(result.args.flags.help).toBe("");
  });

  test("falls back to single command for unknown second word", () => {
    const result = parseArgs(argv("play", "--uri", "spotify:track:abc"));
    expect(result.command).toBe("play");
    expect(result.args.flags.uri).toBe("spotify:track:abc");
  });
});

// --- subcommand flags and positional args ---

describe("subcommand flags and positional args", () => {
  test("subcommand with flags parses correctly", () => {
    const result = parseArgs(argv("playlist", "items", "abc123", "--limit", "50", "--offset", "10"));
    expect(result.command).toBe("playlist items");
    expect(result.args.positional).toEqual(["abc123"]);
    expect(result.args.flags.limit).toBe("50");
    expect(result.args.flags.offset).toBe("10");
  });

  test("subcommand with -- separator", () => {
    const result = parseArgs(argv("playlist", "add", "abc123", "--", "--not-a-flag"));
    expect(result.command).toBe("playlist add");
    expect(result.args.positional).toEqual(["abc123", "--not-a-flag"]);
  });

  test("subcommand with repeated flags", () => {
    const result = parseArgs(argv("playlist", "remove", "abc123", "--match", "foo", "--match", "bar"));
    expect(result.command).toBe("playlist remove");
    expect(result.args.multiFlags.match).toEqual(["foo", "bar"]);
  });
});

// --- help flag ---

describe("--help flag", () => {
  test("--help is captured as a flag for commands", () => {
    const result = parseArgs(argv("playlist", "--help"));
    expect(result.command).toBe("playlist");
    expect(result.args.flags.help).toBe("");
  });

  test("--help is captured as a flag for subcommands", () => {
    const result = parseArgs(argv("playlist", "create", "--help"));
    expect(result.command).toBe("playlist create");
    expect(result.args.flags.help).toBe("");
  });

  test("resolves 2-word and 3-word canonical player subcommands (D24)", () => {
    expect(parseArgs(argv("player", "state")).command).toBe("player state");
    const qa = parseArgs(argv("player", "queue", "add", "spotify:track:4cOdK2wGLETKBW3PvgPWqT", "--device", "d1"));
    expect(qa.command).toBe("player queue add");
    expect(qa.args.positional).toEqual(["spotify:track:4cOdK2wGLETKBW3PvgPWqT"]);
    expect(qa.args.flags.device).toBe("d1");
  });

  test("resolves canonical artist, show, episode, audiobook, and user subcommands (D40, D41)", () => {
    expect(parseArgs(argv("artist", "0OdUWJ0sBjDrqHygGUXeCF")).command).toBe("artist");
    expect(parseArgs(argv("artist", "albums", "AC/DC", "--include-groups", "album,single")).command).toBe(
      "artist albums",
    );
    expect(parseArgs(argv("artist", "follow", "-")).args.positional).toEqual(["-"]);
    expect(parseArgs(argv("artist", "unfollow", "spotify:artist:0OdUWJ0sBjDrqHygGUXeCF")).command).toBe(
      "artist unfollow",
    );
    expect(parseArgs(argv("artist", "following", "--limit", "10")).command).toBe("artist following");

    expect(parseArgs(argv("show", "Science")).command).toBe("show");
    expect(parseArgs(argv("show", "episodes", "Science", "--limit", "5")).command).toBe("show episodes");
    expect(parseArgs(argv("show", "saved")).command).toBe("show saved");
    expect(parseArgs(argv("show", "save", "spotify:show:4rOoJ6Egrf8K2IrywzwOMk")).command).toBe("show save");
    expect(parseArgs(argv("show", "remove", "spotify:show:4rOoJ6Egrf8K2IrywzwOMk")).command).toBe("show remove");

    expect(parseArgs(argv("episode", "How Sound Works")).command).toBe("episode");
    expect(parseArgs(argv("episode", "saved")).command).toBe("episode saved");
    expect(parseArgs(argv("episode", "save", "-")).command).toBe("episode save");
    expect(parseArgs(argv("episode", "remove", "-")).command).toBe("episode remove");

    expect(parseArgs(argv("audiobook", "Dune")).command).toBe("audiobook");
    expect(parseArgs(argv("audiobook", "chapters", "Dune", "--offset", "1")).command).toBe("audiobook chapters");
    expect(parseArgs(argv("audiobook", "saved")).command).toBe("audiobook saved");
    expect(parseArgs(argv("audiobook", "save", "Dune")).command).toBe("audiobook save");
    expect(parseArgs(argv("audiobook", "remove", "Dune")).command).toBe("audiobook remove");

    expect(parseArgs(argv("user", "me")).command).toBe("user me");
    const topParsed = parseArgs(argv("user", "top", "tracks", "--time-range", "short"));
    expect(topParsed.command).toBe("user top");
    expect(topParsed.args.positional).toEqual(["tracks"]);
    expect(topParsed.args.flags["time-range"]).toBe("short");
  });
});

// --- error cases ---

describe("--version flag", () => {
  test("VERSION stays in sync with package.json (D14)", () => {
    expect(VERSION).toBe(pkg.version);
  });

  test("--version is parsed as a command", () => {
    const result = parseArgs(argv("--version"));
    expect(result.command).toBe("--version");
  });

  test("-V is parsed as a command", () => {
    const result = parseArgs(argv("-V"));
    expect(result.command).toBe("-V");
  });

  test("--version outputs version JSON", async () => {
    const proc = Bun.spawn(["bun", "run", "src/cli.ts", "--version"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const text = await new Response(proc.stdout).text();
    const result = JSON.parse(text);
    expect(result).toEqual({ version: VERSION });
  });

  test("-V outputs version JSON", async () => {
    const proc = Bun.spawn(["bun", "run", "src/cli.ts", "-V"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const text = await new Response(proc.stdout).text();
    const result = JSON.parse(text);
    expect(result).toEqual({ version: VERSION });
  });
});

describe("parseArgs errors", () => {
  test("throws on empty argv", () => {
    expect(() => parseArgs(argv())).toThrow(/No command provided/);
  });
});

// --- --text flag integration ---

describe("--text flag", () => {
  test("extractGlobalFlags honors --text=true, --text=false, and rejects invalid values (D13, I7)", () => {
    expect(extractGlobalFlags(argv("auth", "status", "--text=true")).isTextMode).toBe(true);
    expect(extractGlobalFlags(argv("auth", "status", "--text=false")).isTextMode).toBe(false);
    expect(extractGlobalFlags(argv("auth", "status", "--text", "--text=false")).isTextMode).toBe(false);
    expect(() => extractGlobalFlags(argv("auth", "status", "--text=bogus"))).toThrow(/Invalid value for --text/);
  });

  test("extractGlobalFlags honors --no-cache[=true|false], stops at --, and rejects invalid values (CA-6, D13, D47, I7)", () => {
    expect(extractGlobalFlags(argv("track", "abc")).noCache).toBe(false);
    const bare = extractGlobalFlags(argv("track", "abc", "--no-cache"));
    expect(bare.noCache).toBe(true);
    expect(bare.argv).toEqual(argv("track", "abc"));
    expect(extractGlobalFlags(argv("track", "--no-cache=true", "abc")).noCache).toBe(true);
    expect(extractGlobalFlags(argv("track", "--no-cache", "--no-cache=false", "abc")).noCache).toBe(false);
    const afterSeparator = extractGlobalFlags(argv("play", "--", "--no-cache=bogus"));
    expect(afterSeparator.noCache).toBe(false);
    expect(afterSeparator.argv).toEqual(argv("play", "--", "--no-cache=bogus"));
    expect(() => extractGlobalFlags(argv("track", "abc", "--no-cache=bogus"))).toThrow(
      /Invalid value for --no-cache: bogus/,
    );
  });

  test("resolves cache status and cache clear subcommands (CA-3, CA-4, D6, D47)", () => {
    expect(parseArgs(argv("cache", "status")).command).toBe("cache status");
    expect(parseArgs(argv("cache", "clear")).command).toBe("cache clear");
  });

  test("invalid --no-cache with --text formats error in text mode with exit code 1 (CA-6, D1, I7)", async () => {
    const proc = Bun.spawn(["bun", "run", "src/cli.ts", "track", "abc", "--no-cache=bogus", "--text"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const stderr = await new Response(proc.stderr).text();
    const exitCode = await proc.exited;
    expect(exitCode).toBe(1);
    expect(stderr).toContain("Error: Invalid value for --no-cache: bogus [INVALID_ARGUMENT]");
  });

  test("--text does not consume the next positional argument", async () => {
    const proc = Bun.spawn(["bun", "run", "src/cli.ts", "help", "--text"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const text = await new Response(proc.stdout).text();
    expect(text).toContain("Commands:");
    expect(text).not.toContain("{");
  });

  test("--text before positional arg does not eat it", async () => {
    const proc = Bun.spawn(["bun", "run", "src/cli.ts", "--version", "--text"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const text = await new Response(proc.stdout).text();
    expect(text).toContain("spotify-cli v");
    expect(text).not.toContain("{");
  });

  test("error output includes error code in text mode", async () => {
    const proc = Bun.spawn(["bun", "run", "src/cli.ts", "nonexistent", "--text"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const stderr = await new Response(proc.stderr).text();
    expect(stderr).toContain("Error:");
    expect(stderr).toContain("[UNKNOWN_COMMAND]");
  });
});

// --- original multiFlags tests ---

describe("parseArgs multiFlags", () => {
  test("single flag does not appear in multiFlags", () => {
    const result = parseArgs(argv("cmd", "--match", "foo"));
    expect(result.args.flags.match).toBe("foo");
    expect(result.args.multiFlags.match).toBeUndefined();
  });

  test("repeated flags collected in multiFlags", () => {
    const result = parseArgs(argv("cmd", "--match", "foo", "--match", "bar"));
    expect(result.args.flags.match).toBe("bar");
    expect(result.args.multiFlags.match).toEqual(["foo", "bar"]);
  });

  test("three repeated flags all collected", () => {
    const result = parseArgs(argv("cmd", "--match", "a", "--match", "b", "--match", "c"));
    expect(result.args.multiFlags.match).toEqual(["a", "b", "c"]);
  });

  test("different flags tracked independently", () => {
    const result = parseArgs(argv("cmd", "--match", "foo", "--index", "1", "--match", "bar"));
    expect(result.args.multiFlags.match).toEqual(["foo", "bar"]);
    expect(result.args.multiFlags.index).toBeUndefined();
    expect(result.args.flags.index).toBe("1");
  });

  test("repeated flags with = syntax", () => {
    const result = parseArgs(argv("cmd", "--match=foo", "--match=bar"));
    expect(result.args.multiFlags.match).toEqual(["foo", "bar"]);
  });

  test("positional args still work alongside repeated flags", () => {
    const result = parseArgs(argv("cmd", "pos1", "--match", "foo", "pos2", "--match", "bar"));
    expect(result.args.positional).toEqual(["pos1", "pos2"]);
    expect(result.args.multiFlags.match).toEqual(["foo", "bar"]);
  });

  test("rejects non-boolean flags with a missing value while allowing explicit empty strings (D13, I7)", () => {
    expect(() => parseArgs(argv("playlist", "update", "abc123", "--description"))).toThrow(
      /--description requires a value/,
    );
    expect(() => parseArgs(argv("playlist", "update", "abc123", "--description", "--public"))).toThrow(
      /--description requires a value/,
    );
    expect(parseArgs(argv("playlist", "update", "abc123", "--description", "")).args.flags.description).toBe("");
    expect(parseArgs(argv("playlist", "update", "abc123", "--description=")).args.flags.description).toBe("");
  });

  test("does not print help when --help=false is passed to a command (D13, I7)", async () => {
    const proc = Bun.spawn(["bun", "run", "src/cli.ts", "cache", "status", "--help=false"], {
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, HOME: "/tmp/spotify-cli-help-false-test" },
    });
    const stdout = await new Response(proc.stdout).text();
    const exitCode = await proc.exited;
    expect(exitCode).toBe(0);
    expect(JSON.parse(stdout)).toMatchObject({ status: "empty" });
  });
});
