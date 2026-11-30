import type { ItemSummary, ResolvedMatch } from "../shared/entity.ts";
import type { OutputMode } from "../shared/types.ts";
import type {
  CurrentlyPlaying,
  CurrentlyPlayingType,
  Device,
  PlayableItem,
  PlaybackError,
  PlaybackState,
  PlayHistory,
  PlayResult,
  Queue,
  QueueAddResult,
  TransportResult,
} from "./nouns.ts";

function formatItemDetails(item: PlayableItem): string {
  switch (item.type) {
    case "track":
      return `${item.name} - ${item.artists.join(", ")} (${item.album})`;
    case "episode":
      return `${item.name} - ${item.show}`;
    default:
      return item satisfies never;
  }
}

function formatQueueItem(item: PlayableItem): string {
  switch (item.type) {
    case "track":
      return formatItemDetails(item);
    case "episode":
      return `[episode] ${formatItemDetails(item)}`;
    default:
      return item satisfies never;
  }
}

function formatActiveHeader(
  status: "playing" | "paused",
  currentlyPlayingType: CurrentlyPlayingType,
  item: PlayableItem | null,
): string {
  const prefix = status === "playing" ? "Playing" : "Paused";
  if (currentlyPlayingType === "ad") {
    return `${prefix} [ad]: Advertisement`;
  }
  if (item === null) {
    return `${prefix} [${currentlyPlayingType}]: Unknown item`;
  }
  switch (item.type) {
    case "track":
      return `${prefix}: ${formatItemDetails(item)}`;
    case "episode":
      return `${prefix} [episode]: ${formatItemDetails(item)}`;
    default:
      return item satisfies never;
  }
}

function formatProgress(progressMs: number | null, item: PlayableItem | null): string {
  if (item !== null) {
    return `Progress: ${progressMs === null ? "n/a" : progressMs} / ${item.duration_ms} ms`;
  }
  return progressMs !== null ? `Progress: ${progressMs} ms` : "Progress: n/a";
}

function formatDeviceSummary(device: Device): string {
  const volume = device.volume_percent === null ? "n/a" : `${device.volume_percent}%`;
  const flags: string[] = [];
  if (device.is_active) flags.push("active");
  if (device.is_restricted) flags.push("restricted");
  const suffix = flags.length > 0 ? `, ${flags.join(", ")}` : "";
  return `${device.name} (${device.type}, id=${device.id ?? "none"}, volume=${volume}${suffix})`;
}

/**
 * Format {@link PlaybackState} in JSON or `--text` mode with full field parity (D1, D28, I1).
 *
 * @param state - Parsed playback state.
 * @param mode - Target output mode.
 * @returns Non-empty output lines.
 */
export function formatPlaybackState(state: PlaybackState, mode: OutputMode): readonly string[] {
  switch (mode) {
    case "json":
      return [JSON.stringify(state)];
    case "text": {
      if (state.status === "not_playing") {
        return ["Not playing"];
      }
      const lines = [
        formatActiveHeader(state.status, state.currently_playing_type, state.item),
        formatProgress(state.progress_ms, state.item),
      ];
      if (state.context !== undefined) {
        lines.push(`Context: ${state.context.type} (${state.context.uri})`);
      }
      lines.push(
        `Device: ${formatDeviceSummary(state.device)}`,
        `Shuffle: ${state.shuffle_state ? "on" : "off"} | Repeat: ${state.repeat_state}`,
      );
      return lines;
    }
    default:
      return mode satisfies never;
  }
}

/**
 * Format {@link CurrentlyPlaying} in JSON or `--text` mode with full field parity (D1, D28, I1).
 *
 * @param current - Parsed currently playing state.
 * @param mode - Target output mode.
 * @returns Non-empty output lines.
 */
export function formatCurrentlyPlaying(current: CurrentlyPlaying, mode: OutputMode): readonly string[] {
  switch (mode) {
    case "json":
      return [JSON.stringify(current)];
    case "text": {
      if (current.status === "not_playing") {
        return ["Not playing"];
      }
      const lines = [
        formatActiveHeader(current.status, current.currently_playing_type, current.item),
        formatProgress(current.progress_ms, current.item),
      ];
      if (current.context !== undefined) {
        lines.push(`Context: ${current.context.type} (${current.context.uri})`);
      }
      return lines;
    }
    default:
      return mode satisfies never;
  }
}

/**
 * Format available {@link Device} entries in JSON or `--text` mode with full field parity (D1, I1).
 *
 * @param devices - Parsed device list.
 * @param mode - Target output mode.
 * @returns Non-empty output lines.
 */
export function formatDevices(devices: readonly Device[], mode: OutputMode): readonly string[] {
  switch (mode) {
    case "json":
      return [JSON.stringify({ devices })];
    case "text": {
      if (devices.length === 0) {
        return ["No devices"];
      }
      return devices.map((device, idx) => `${idx + 1}. ${formatDeviceSummary(device)}`);
    }
    default:
      return mode satisfies never;
  }
}

/**
 * Format {@link Queue} in JSON or `--text` mode with full field parity (D1, D2, I1).
 *
 * @param queue - Parsed playback queue.
 * @param mode - Target output mode.
 * @returns Non-empty output lines.
 */
export function formatQueue(queue: Queue, mode: OutputMode): readonly string[] {
  switch (mode) {
    case "json":
      return [JSON.stringify(queue)];
    case "text": {
      const lines: string[] = [];
      if (queue.currently_playing !== null) {
        lines.push(`Now playing: ${formatQueueItem(queue.currently_playing)}`);
      }
      if (queue.queue.length === 0) {
        lines.push("Queue is empty");
      } else {
        lines.push("Queue:");
        queue.queue.forEach((item, idx) => {
          lines.push(`${idx + 1}. ${formatQueueItem(item)}`);
        });
      }
      return lines;
    }
    default:
      return mode satisfies never;
  }
}

/**
 * Format {@link PlayHistory} in JSON or `--text` mode preserving `played_at` timestamps (D1, I1).
 *
 * @param history - Parsed play history.
 * @param mode - Target output mode.
 * @returns Non-empty output lines.
 */
export function formatPlayHistory(history: PlayHistory, mode: OutputMode): readonly string[] {
  switch (mode) {
    case "json":
      return [JSON.stringify(history)];
    case "text": {
      if (history.items.length === 0) {
        return ["No recent tracks"];
      }
      return history.items.map(
        (entry, idx) => `${idx + 1}. ${formatItemDetails(entry.track)} [played_at=${entry.played_at}]`,
      );
    }
    default:
      return mode satisfies never;
  }
}

/**
 * Format a {@link TransportResult} in JSON or `--text` mode with full field parity (D1, D24, I1).
 *
 * @param result - Structured transport or transfer result.
 * @param mode - Target output mode.
 * @returns Non-empty output lines.
 */
export function formatTransportResult(result: TransportResult, mode: OutputMode): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(result)];
  }
  const deviceSuffix = (deviceId: string | undefined): string =>
    deviceId !== undefined ? ` (device=${deviceId})` : "";
  switch (result.status) {
    case "paused":
      return [`Paused${deviceSuffix(result.device_id)}`];
    case "skipped_next":
      return [`Skipped to next${deviceSuffix(result.device_id)}`];
    case "skipped_previous":
      return [`Skipped to previous${deviceSuffix(result.device_id)}`];
    case "seeked":
      return [`Seeked to ${result.position_ms}ms${deviceSuffix(result.device_id)}`];
    case "volume_set":
      return [`Volume set to ${result.volume}${deviceSuffix(result.device_id)}`];
    case "shuffle_set":
      return [`Shuffle ${result.shuffle ? "on" : "off"}${deviceSuffix(result.device_id)}`];
    case "repeat_set":
      return [`Repeat ${result.repeat}${deviceSuffix(result.device_id)}`];
    case "transferred": {
      const playSuffix = result.play !== undefined ? ` (play=${result.play})` : "";
      return [`Transferred playback to ${result.device_id}${playSuffix}`];
    }
    default:
      return result satisfies never;
  }
}

function formatItemSummary(summary: ItemSummary): string {
  switch (summary.type) {
    case "track":
      return `${summary.name} - ${summary.artist} (${summary.album})`;
    case "episode":
      return `[episode] ${summary.name} - ${summary.show}`;
    case "album":
      return `${summary.name} - ${summary.artist}`;
    case "artist":
      return summary.name;
    case "playlist":
      return `${summary.name} - ${summary.owner}`;
    case "show":
      return `${summary.name} - ${summary.publisher}`;
    case "audiobook":
      return `${summary.name} - ${summary.authors}`;
    default:
      return summary satisfies never;
  }
}

function formatSearchedLines(searched: readonly ResolvedMatch[] | undefined): readonly string[] {
  if (!searched || searched.length === 0) return [];
  return searched.map((entry) => `Searched: "${entry.query}" -> ${formatItemSummary(entry.match)}`);
}

/**
 * Format a {@link PlayResult} in JSON or `--text` mode with full field parity (D1, D27, I1, I8).
 *
 * @param result - Structured `play` result.
 * @param mode - Target output mode.
 * @returns Non-empty output lines.
 */
export function formatPlayResult(result: PlayResult, mode: OutputMode): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(result)];
  }
  const first = result.items?.[0];
  const header =
    first !== undefined && result.uri !== undefined
      ? `Playing: ${formatItemSummary(first)} (${result.uri})`
      : result.uri !== undefined
        ? `Playing: ${result.uri}`
        : "Playing";
  return [header, ...formatSearchedLines(result.searched)];
}

/**
 * Format a {@link QueueAddResult} in JSON or `--text` mode with full field parity (D1, D27, I1, I8).
 *
 * @param result - Structured `queue add` result.
 * @param mode - Target output mode.
 * @returns Non-empty output lines.
 */
export function formatQueueAddResult(result: QueueAddResult, mode: OutputMode): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(result)];
  }
  const first = result.items?.[0];
  const header =
    first !== undefined
      ? `Added to queue: ${formatItemSummary(first)} (${result.uri})`
      : `Added to queue: ${result.uri}`;
  return [header, ...formatSearchedLines(result.searched)];
}

/**
 * Format a {@link PlaybackError} for harness output (`[<exitCode>/<code>] <message>`).
 *
 * @param error - Structured playback error.
 * @returns Formatted error string.
 */
export function formatPlaybackError(error: PlaybackError): string {
  return `[${error.exitCode}/${error.code}] ${error.message}`;
}
