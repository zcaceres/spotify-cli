import { describe, expect, it } from "bun:test";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const FIXTURES_DIR = join(import.meta.dir, "../../fixtures");
const RESERVED_EMAIL_RE = /^[^@\s]+@example\.(?:com|org|net)$/i;
const POSSESSIVE_DEVICE_RE = /['’]s\b/i;
const MACHINE_HOSTNAME_RE = /^(?:DESKTOP|LAPTOP)-[A-Z0-9]{5,}$/;
const SPOTIFY_TOKEN_RE = /\b(?:BQ|AQ)[A-Za-z0-9_-]{40,}\b/;

function collectFieldValues(node: unknown, keyName: string, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const item of node) collectFieldValues(item, keyName, out);
    return out;
  }
  if (typeof node === "object" && node !== null) {
    for (const [k, v] of Object.entries(node)) {
      if (k === keyName && typeof v === "string") {
        out.push(v);
      } else {
        collectFieldValues(v, keyName, out);
      }
    }
  }
  return out;
}

describe("fixtures privacy guard (D14, I10)", () => {
  it("contains zero real email addresses, personal device names, machine hostnames, or OAuth tokens", async () => {
    const entries = (await readdir(FIXTURES_DIR)).filter((name) => name.endsWith(".json"));
    expect(entries.length).toBeGreaterThan(0);

    for (const file of entries) {
      const raw = await readFile(join(FIXTURES_DIR, file), "utf8");
      expect(SPOTIFY_TOKEN_RE.test(raw)).toBe(false);

      const parsed: unknown = JSON.parse(raw);
      for (const email of collectFieldValues(parsed, "email")) {
        expect(email).toMatch(RESERVED_EMAIL_RE);
      }

      if (file === "devices.json") {
        for (const deviceName of collectFieldValues(parsed, "name")) {
          expect(POSSESSIVE_DEVICE_RE.test(deviceName)).toBe(false);
          expect(MACHINE_HOSTNAME_RE.test(deviceName)).toBe(false);
        }
      }
    }
  });
});
