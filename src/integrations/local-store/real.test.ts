import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type AuthSession, ClientId } from "../../auth/nouns.ts";
import { createRealLocalStore } from "./real.ts";

let tempDir: string;

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), "spotify-cli-store-"));
});

afterEach(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe("createRealLocalStore", () => {
  const sampleSession: AuthSession = {
    accessToken: "acc_1",
    refreshToken: "ref_1",
    expiresAt: 1767607200000,
    scope: ["user-read-private", "user-read-playback-position"],
  };

  it("returns missing when tokens.json does not exist", async () => {
    const store = createRealLocalStore({ configDir: join(tempDir, "cfg") });
    expect(await store.readSession()).toEqual({ kind: "missing" });
  });

  it("writes tokens.json and config.json atomically with 0o600 permissions inside 0o700 dir", async () => {
    const configDir = join(tempDir, "nested");
    const store = createRealLocalStore({ configDir });

    await store.writeClientConfig({ clientId: ClientId("my_client_id") });
    await store.writeSession(sampleSession);

    expect(statSync(configDir).mode & 0o777).toBe(0o700);
    expect(statSync(join(configDir, "config.json")).mode & 0o777).toBe(0o600);
    expect(statSync(join(configDir, "tokens.json")).mode & 0o777).toBe(0o600);

    expect(await store.readClientConfig()).toEqual({ clientId: ClientId("my_client_id") });
    expect(await store.readSession()).toEqual({ kind: "present", session: sampleSession });
  });

  it("upgrades legacy space-delimited scope string in tokens.json seamlessly", async () => {
    const store = createRealLocalStore({ configDir: tempDir });
    writeFileSync(
      join(tempDir, "tokens.json"),
      JSON.stringify({
        access_token: "legacy_acc",
        refresh_token: "legacy_ref",
        expires_at: 1767607200000,
        scope: "user-read-private user-read-email",
      }),
      "utf8",
    );

    expect(await store.readSession()).toEqual({
      kind: "present",
      session: {
        accessToken: "legacy_acc",
        refreshToken: "legacy_ref",
        expiresAt: 1767607200000,
        scope: ["user-read-private", "user-read-email"],
      },
    });
  });

  it("reports corrupted on invalid JSON or schema-invalid tokens.json", async () => {
    const store = createRealLocalStore({ configDir: tempDir });
    writeFileSync(join(tempDir, "tokens.json"), "{broken", "utf8");
    const badJson = await store.readSession();
    expect(badJson.kind).toBe("corrupted");

    writeFileSync(join(tempDir, "tokens.json"), JSON.stringify({ access_token: "only_access" }), "utf8");
    const badSchema = await store.readSession();
    expect(badSchema.kind).toBe("corrupted");
  });

  it("deletes tokens.json idempotently while preserving config.json", async () => {
    const store = createRealLocalStore({ configDir: tempDir });
    await store.writeClientConfig({ clientId: ClientId("keep_me") });
    await store.writeSession(sampleSession);

    await store.deleteSession();
    await store.deleteSession();

    expect(await store.readSession()).toEqual({ kind: "missing" });
    expect(await store.readClientConfig()).toEqual({ clientId: ClientId("keep_me") });
  });

  it("handles corrupt config.json gracefully without throwing", async () => {
    const store = createRealLocalStore({ configDir: tempDir });
    writeFileSync(join(tempDir, "config.json"), "not-json", "utf8");
    expect(await store.readClientConfig()).toBeUndefined();
  });

  it("ignores whitespace-only client_id in config.json (AU-2, D5)", async () => {
    const store = createRealLocalStore({ configDir: tempDir });
    writeFileSync(join(tempDir, "config.json"), JSON.stringify({ client_id: "   " }), "utf8");
    expect(await store.readClientConfig()).toBeUndefined();
  });

  it("trims surrounding whitespace on client_id in config.json (D5)", async () => {
    const store = createRealLocalStore({ configDir: tempDir });
    writeFileSync(join(tempDir, "config.json"), JSON.stringify({ client_id: "  my_id  " }), "utf8");
    expect(await store.readClientConfig()).toEqual({ clientId: ClientId("my_id") });
  });

  it("cleans up temp files if atomic rename fails when writing tokens.json (D15, I6)", async () => {
    const store = createRealLocalStore({ configDir: tempDir });
    // Create a directory at tokens.json so rename() fails after writeFile/chmod succeed
    mkdirSync(join(tempDir, "tokens.json"));

    await expect(store.writeSession(sampleSession)).rejects.toThrow();
    const leftoverTmp = readdirSync(tempDir).filter((name) => name.startsWith(".tmp."));
    expect(leftoverTmp).toEqual([]);
  });
});
