/**
 * Playback `--text` CLI formatters delegating to `src/playback/format.ts` with raw-payload fallbacks (D1, D5, I1, I2).
 *
 * @module
 */

import { z } from "zod";
import {
  formatCurrentlyPlaying as formatCurrentlyPlayingLines,
  formatDevices as formatDevicesLines,
  formatPlaybackState as formatPlaybackStateLines,
  formatPlayHistory as formatPlayHistoryLines,
  formatPlayResult as formatPlayResultLines,
  formatQueueAddResult as formatQueueAddResultLines,
  formatQueue as formatQueueLines,
  formatTransportResult as formatTransportResultLines,
} from "../playback/format.ts";
import type {
  CurrentlyPlaying,
  Device,
  PlaybackState,
  PlayHistory,
  PlayResult,
  Queue,
  QueueAddResult,
  RepeatState,
} from "../playback/nouns.ts";
import { numberedList, type Rec, rawQueueItemLine, str, trackLine } from "./shared.ts";

function optionalDeviceId(data: unknown): string | undefined {
  return typeof data === "object" && data !== null ? ((data as Rec).device_id as string | undefined) : undefined;
}

function formatSimpleTransport(status: "paused" | "skipped_next" | "skipped_previous", data?: unknown): string {
  const deviceId = optionalDeviceId(data);
  return formatTransportResultLines(
    { status, ...(deviceId !== undefined ? { device_id: deviceId } : {}) },
    "text",
  ).join("\n");
}

/** Formats `spotify player state` with full field parity via `src/playback/format.ts` (D1, D28, I1). */
export function formatPlaybackState(data: unknown): string {
  if (typeof data !== "object" || data === null) return "Not playing";
  return formatPlaybackStateLines(data as PlaybackState, "text").join("\n");
}

/** Formats `spotify now` — delegates to `src/playback/format.ts` for full JSON/`--text` parity (D1, D28, I1). */
export function formatNow(data: unknown): string {
  if (typeof data !== "object" || data === null) return "Not playing";
  const d = data as Rec;
  if (d.status === "not_playing") return "Not playing";
  if (d.status === "playing" || d.status === "paused") {
    return formatCurrentlyPlayingLines(data as CurrentlyPlaying, "text").join("\n");
  }
  const item = d.item as Rec | undefined;
  if (!item) return "Not playing";
  return `Now playing: ${trackLine(item)}`;
}

/** Formats `spotify play` via `src/playback/format.ts` (D1, D12, I1). */
export function formatPlay(data: unknown): string {
  if (typeof data === "object" && data !== null && (data as Rec).status === "playing") {
    return formatPlayResultLines(data as PlayResult, "text").join("\n");
  }
  return str(data);
}

/** Formats `spotify pause` via `src/playback/format.ts` (D1, I1). */
export function formatPause(data?: unknown): string {
  return formatSimpleTransport("paused", data);
}

/** Formats `spotify next` via `src/playback/format.ts` (D1, I1). */
export function formatNext(data?: unknown): string {
  return formatSimpleTransport("skipped_next", data);
}

/** Formats `spotify prev` via `src/playback/format.ts` (D1, I1). */
export function formatPrev(data?: unknown): string {
  return formatSimpleTransport("skipped_previous", data);
}

/** Formats `spotify seek` via `src/playback/format.ts` (D1, I1). */
export function formatSeek(data: unknown): string {
  const d = data as Rec;
  const deviceId = d.device_id as string | undefined;
  return formatTransportResultLines(
    {
      status: "seeked",
      position_ms: Number(d.position_ms ?? 0),
      ...(deviceId !== undefined ? { device_id: deviceId } : {}),
    },
    "text",
  ).join("\n");
}

/** Formats `spotify volume` via `src/playback/format.ts` (D1, I1). */
export function formatVolume(data: unknown): string {
  const d = data as Rec;
  const deviceId = d.device_id as string | undefined;
  return formatTransportResultLines(
    {
      status: "volume_set",
      volume: Number(d.volume ?? 0),
      ...(deviceId !== undefined ? { device_id: deviceId } : {}),
    },
    "text",
  ).join("\n");
}

/** Formats `spotify shuffle` via `src/playback/format.ts` (D1, I1). */
export function formatShuffle(data: unknown): string {
  const d = data as Rec;
  const deviceId = d.device_id as string | undefined;
  return formatTransportResultLines(
    {
      status: "shuffle_set",
      shuffle: Boolean(d.shuffle),
      ...(deviceId !== undefined ? { device_id: deviceId } : {}),
    },
    "text",
  ).join("\n");
}

/** Formats `spotify repeat` via `src/playback/format.ts` (D1, I1). */
export function formatRepeat(data: unknown): string {
  const d = data as Rec;
  const deviceId = d.device_id as string | undefined;
  const repeat: RepeatState = d.repeat === "track" || d.repeat === "context" ? d.repeat : "off";
  return formatTransportResultLines(
    {
      status: "repeat_set",
      repeat,
      ...(deviceId !== undefined ? { device_id: deviceId } : {}),
    },
    "text",
  ).join("\n");
}

const NormalizedTrackSchema = z.object({
  type: z.literal("track"),
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  artists: z.array(z.string()),
  album: z.string(),
  duration_ms: z.number(),
});

const NormalizedEpisodeSchema = z.object({
  type: z.literal("episode"),
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  show: z.string(),
  duration_ms: z.number(),
});

const NormalizedPlayableItemSchema = z.discriminatedUnion("type", [NormalizedTrackSchema, NormalizedEpisodeSchema]);

const NormalizedQueueSchema = z.object({
  currently_playing: NormalizedPlayableItemSchema.nullable(),
  queue: z.array(NormalizedPlayableItemSchema),
});

const NormalizedPlayHistorySchema = z.object({
  items: z.array(
    z.object({
      played_at: z.string(),
      track: NormalizedTrackSchema,
    }),
  ),
});

function parseNormalizedQueue(data: unknown): Queue | undefined {
  const parsed = NormalizedQueueSchema.safeParse(data);
  return parsed.success ? parsed.data : undefined;
}

function parseNormalizedPlayHistory(data: unknown): PlayHistory | undefined {
  const parsed = NormalizedPlayHistorySchema.safeParse(data);
  return parsed.success ? parsed.data : undefined;
}

/** Formats `spotify queue` via `src/playback/format.ts` (D1, D2, I1). */
export function formatQueue(data: unknown): string {
  if (typeof data !== "object" || data === null) return "(empty queue)";
  const normalized = parseNormalizedQueue(data);
  if (normalized !== undefined) {
    return formatQueueLines(normalized, "text").join("\n");
  }
  const currently = Reflect.get(data, "currently_playing");
  const queue = Reflect.get(data, "queue");
  const lines: string[] = [];
  if (currently) lines.push(`Now playing: ${rawQueueItemLine(currently)}`);
  if (Array.isArray(queue) && queue.length > 0) {
    lines.push("Queue:");
    lines.push(numberedList(queue, rawQueueItemLine));
  } else {
    lines.push("Queue is empty");
  }
  return lines.join("\n");
}

/** Formats `spotify queue add` via `src/playback/format.ts` (D1, D12, I1). */
export function formatQueueAdd(data: unknown): string {
  const d = data as Rec;
  if (d.status === "added_to_queue" && typeof d.uri === "string") {
    return formatQueueAddResultLines(data as QueueAddResult, "text").join("\n");
  }
  return `Added to queue: ${d.uri}`;
}

/** Formats `spotify devices` via `src/playback/format.ts` (D1, I1). */
export function formatDevices(data: unknown): string {
  if (typeof data !== "object" || data === null) return "No devices";
  const d = data as Rec;
  const devices = (d.devices ?? d) as unknown[];
  if (!Array.isArray(devices) || devices.length === 0) return "No devices";
  return formatDevicesLines(devices as readonly Device[], "text").join("\n");
}

/** Formats `spotify transfer` via `src/playback/format.ts` (D1, I1). */
export function formatTransfer(data: unknown): string {
  const d = data as Rec;
  const play = typeof d.play === "boolean" ? d.play : undefined;
  return formatTransportResultLines(
    {
      status: "transferred",
      device_id: str(d.device_id),
      ...(play !== undefined ? { play } : {}),
    },
    "text",
  ).join("\n");
}

/** Formats `spotify recent` via `src/playback/format.ts` (D1, I1). */
export function formatRecent(data: unknown): string {
  if (typeof data !== "object" || data === null) return "No recent tracks";
  const normalized = parseNormalizedPlayHistory(data);
  if (normalized !== undefined) {
    return formatPlayHistoryLines(normalized, "text").join("\n");
  }
  const items = Reflect.get(data, "items");
  if (!Array.isArray(items) || items.length === 0) return "No recent tracks";
  return numberedList(items, (item) => {
    const track = typeof item === "object" && item !== null ? (Reflect.get(item, "track") ?? item) : item;
    return trackLine(track);
  });
}
