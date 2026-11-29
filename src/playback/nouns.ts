import type { EntityReference, ItemSummary, ResolvedMatch } from "../shared/entity.ts";

/** Query parameter value requesting both tracks and podcast episodes on playback endpoints (D26). */
export const PLAYBACK_ADDITIONAL_TYPES = "track,episode";

/** Minimum allowed value for `recent --limit` (D30). */
export const RECENT_LIMIT_MIN = 1;

/** Maximum allowed value for `recent --limit` (D30). */
export const RECENT_LIMIT_MAX = 50;

/** A Spotify Connect playback device (D1, D2, D28, I1). */
export type Device = {
  /** Spotify device identifier, or `null` when unavailable. */
  readonly id: string | null;
  /** Human-readable device name. */
  readonly name: string;
  /** Spotify device category (e.g. `Computer`, `Smartphone`, `Speaker`). */
  readonly type: string;
  /** Whether this device is currently active. */
  readonly is_active: boolean;
  /** Whether controlling playback on this device is restricted. */
  readonly is_restricted: boolean;
  /** Current volume percentage (`0`–`100`), or `null` if volume is unsupported. */
  readonly volume_percent: number | null;
};

/** Normalized music track returned by playback endpoints (D2, D28, I2). */
export type Track = {
  /** Discriminator identifying a track. */
  readonly type: "track";
  /** Spotify track ID. */
  readonly id: string;
  /** Canonical Spotify track URI (`spotify:track:<id>`). */
  readonly uri: string;
  /** Track title. */
  readonly name: string;
  /** Ordered list of artist names. */
  readonly artists: readonly string[];
  /** Album title. */
  readonly album: string;
  /** Track duration in milliseconds. */
  readonly duration_ms: number;
};

/** Normalized podcast episode returned by playback endpoints (D2, D26, D28, I2). */
export type Episode = {
  /** Discriminator identifying an episode. */
  readonly type: "episode";
  /** Spotify episode ID. */
  readonly id: string;
  /** Canonical Spotify episode URI (`spotify:episode:<id>`). */
  readonly uri: string;
  /** Episode title. */
  readonly name: string;
  /** Parent podcast show name. */
  readonly show: string;
  /** Episode duration in milliseconds. */
  readonly duration_ms: number;
};

/** Any playable catalog item returned by playback endpoints (D2, D26, D31, I2). */
export type PlayableItem = Track | Episode;

/** Container context (album, playlist, artist, or show) currently playing (D25, D28, D31). */
export type PlaybackContext = {
  /** Context kind (`album`, `playlist`, `artist`, `show`, etc.). */
  readonly type: string;
  /** Canonical Spotify URI of the playing context. */
  readonly uri: string;
};

/** Spotify's reported currently playing item category (D2, D28, I2). */
export type CurrentlyPlayingType = "track" | "episode" | "ad" | "unknown";

/** Supported Spotify playback repeat modes. */
export type RepeatState = "off" | "track" | "context";

/** Full active or idle playback state from `GET /me/player` (D28). */
export type PlaybackState =
  | { readonly status: "not_playing" }
  | {
      /** Active transport status (`playing` or `paused`). */
      readonly status: "playing" | "paused";
      /** Whether audio is actively playing. */
      readonly is_playing: boolean;
      /** Category of currently playing item (`track`, `episode`, `ad`, or `unknown`). */
      readonly currently_playing_type: CurrentlyPlayingType;
      /** Current playback position in milliseconds, or `null`. */
      readonly progress_ms: number | null;
      /** Currently playing track or episode, or `null` (e.g. during ads). */
      readonly item: PlayableItem | null;
      /** Active Spotify Connect device. */
      readonly device: Device;
      /** Whether shuffle is enabled. */
      readonly shuffle_state: boolean;
      /** Current repeat mode. */
      readonly repeat_state: RepeatState;
      /** Optional playback container context. */
      readonly context?: PlaybackContext;
    };

/** Currently playing summary from `GET /me/player/currently-playing` (D28, D31). */
export type CurrentlyPlaying =
  | { readonly status: "not_playing" }
  | {
      /** Active transport status (`playing` or `paused`). */
      readonly status: "playing" | "paused";
      /** Whether audio is actively playing. */
      readonly is_playing: boolean;
      /** Category of currently playing item (`track`, `episode`, `ad`, or `unknown`). */
      readonly currently_playing_type: CurrentlyPlayingType;
      /** Current playback position in milliseconds, or `null`. */
      readonly progress_ms: number | null;
      /** Currently playing track or episode, or `null` (e.g. during ads). */
      readonly item: PlayableItem | null;
      /** Optional playback container context. */
      readonly context?: PlaybackContext;
    };

/** Playback queue from `GET /me/player/queue` (D2, I2). */
export type Queue = {
  /** Currently playing item, or `null` when idle. */
  readonly currently_playing: PlayableItem | null;
  /** Upcoming queued tracks and episodes. */
  readonly queue: readonly PlayableItem[];
};

/** Single play history entry from `GET /me/player/recently-played`. */
export type PlayHistoryEntry = {
  /** ISO-8601 timestamp when the track finished playing. */
  readonly played_at: string;
  /** Normalized track summary. */
  readonly track: Track;
};

/** Play history response from `GET /me/player/recently-played`. */
export type PlayHistory = {
  /** Ordered list of recently played entries. */
  readonly items: readonly PlayHistoryEntry[];
};

/** Raw unvalidated string flags passed to `recent`. */
export type RecentQueryInput = {
  /** Raw `--limit` flag value. */
  readonly limit?: string;
  /** Raw `--after` cursor flag value (Unix ms). */
  readonly after?: string;
  /** Raw `--before` cursor flag value (Unix ms). */
  readonly before?: string;
};

/** Validated query parameters for `GET /me/player/recently-played` (D30). */
export type RecentQuery = {
  /** Maximum number of entries to return (`1`–`50`). */
  readonly limit?: number;
  /** Return items played after this Unix ms timestamp. */
  readonly after?: number;
  /** Return items played before this Unix ms timestamp. */
  readonly before?: number;
};

/** Structured error codes emitted by the `src/playback/` domain core (D13, D29). */
export type PlaybackErrorCode =
  | "INVALID_ARGUMENT"
  | "API_ERROR"
  | "NO_ACTIVE_DEVICE"
  | "PREMIUM_REQUIRED"
  | "NOT_FOUND"
  | "FORBIDDEN";

/** Structured failure returned by playback domain verbs (D13, D29, D30). */
export type PlaybackError = {
  /** CLI exit code (`1` args, `3` API). */
  readonly exitCode: 1 | 3;
  /** Machine-readable error code. */
  readonly code: PlaybackErrorCode;
  /** Human-readable error explanation. */
  readonly message: string;
};

/** Validated request payload for `seek` (D30). */
export type SeekRequest = {
  /** Non-negative seek position in milliseconds. */
  readonly positionMs: number;
  /** Optional target Spotify Connect device ID. */
  readonly deviceId?: string;
};

/** Validated request payload for `volume` (D30). */
export type VolumeRequest = {
  /** Volume percentage (`0`–`100`). */
  readonly volumePercent: number;
  /** Optional target Spotify Connect device ID. */
  readonly deviceId?: string;
};

/** Validated request payload for `shuffle`. */
export type ShuffleRequest = {
  /** Whether shuffle should be enabled (`true`) or disabled (`false`). */
  readonly state: boolean;
  /** Optional target Spotify Connect device ID. */
  readonly deviceId?: string;
};

/** Validated request payload for `repeat`. */
export type RepeatRequest = {
  /** Target repeat mode (`off`, `track`, or `context`). */
  readonly state: RepeatState;
  /** Optional target Spotify Connect device ID. */
  readonly deviceId?: string;
};

/** Validated request payload for `transfer` (D30). */
export type TransferRequest = {
  /** Target Spotify Connect device ID. */
  readonly deviceId: string;
  /** Optional play state (`true` starts playback on the target device, `false` preserves paused state). */
  readonly play?: boolean;
};

/** Output contract for transport and device-transfer commands (D1, D24, I1). */
export type TransportResult =
  | { readonly status: "paused"; readonly device_id?: string }
  | { readonly status: "skipped_next"; readonly device_id?: string }
  | { readonly status: "skipped_previous"; readonly device_id?: string }
  | { readonly status: "seeked"; readonly position_ms: number; readonly device_id?: string }
  | { readonly status: "volume_set"; readonly volume: number; readonly device_id?: string }
  | { readonly status: "shuffle_set"; readonly shuffle: boolean; readonly device_id?: string }
  | { readonly status: "repeat_set"; readonly repeat: RepeatState; readonly device_id?: string }
  | { readonly status: "transferred"; readonly device_id: string; readonly play?: boolean };

/** Supported catalog types for `play` resolution and `--type` (D25). */
export type PlayTargetType = "track" | "album" | "artist" | "playlist" | "show" | "episode";

/** Supported catalog types for `queue add` (D26). */
export type QueueTargetType = "track" | "episode";

/** Raw unvalidated input flags/arguments for `play` (D25, D30). */
export type PlayInput = {
  /** Positional target or `--uri` value. */
  readonly uriOrTarget?: string;
  /** Explicit `--context` target value. */
  readonly context?: string;
  /** Optional `--type` override (`track`, `album`, `artist`, `playlist`, `show`, `episode`). */
  readonly type?: string;
  /** Optional target Spotify Connect device ID. */
  readonly deviceId?: string;
  /** Raw `--offset` flag value. */
  readonly offset?: string;
  /** Raw `--position` flag value (ms). */
  readonly position?: string;
};

/** Validated `play` input before external catalog search or metadata lookup (D25, D30). */
export type ValidatedPlayInput =
  | {
      /** Resume active playback without a new target. */
      readonly kind: "resume";
      /** Optional target device ID. */
      readonly deviceId?: string;
      /** Optional seek position in milliseconds. */
      readonly positionMs?: number;
    }
  | {
      /** Play a specific URI, bare ID, or search query target. */
      readonly kind: "target";
      /** Parsed entity reference. */
      readonly ref: EntityReference;
      /** Target catalog type used when resolving a bare ID or search query. */
      readonly searchType: PlayTargetType;
      /** Whether `--context` was explicitly passed. */
      readonly explicitContext: boolean;
      /** Optional target device ID. */
      readonly deviceId?: string;
      /** Optional 0-based track offset inside a container context. */
      readonly offset?: number;
      /** Optional starting position in milliseconds. */
      readonly positionMs?: number;
    };

/** Outbound request payload for `PUT /me/player/play` (D25). */
export type PlayRequest = {
  /** Optional target device ID query param. */
  readonly deviceId?: string;
  /** Container URI (`album`, `playlist`, `artist`, `show`). */
  readonly contextUri?: string;
  /** Playable item URIs (`track`, `episode`). */
  readonly uris?: readonly string[];
  /** Optional 0-based offset within `contextUri`. */
  readonly offset?: { readonly position: number };
  /** Optional starting position in milliseconds. */
  readonly positionMs?: number;
};

/** Structured output contract for `play` with optional enrichment and search attribution (D27, I8). */
export type PlayResult = {
  /** Fixed status indicator. */
  readonly status: "playing";
  /** Canonical Spotify URI that was started, when a target was supplied. */
  readonly uri?: string;
  /** Best-effort enriched item summary list. */
  readonly items?: readonly ItemSummary[];
  /** Search attribution when search-then-act resolved a query. */
  readonly searched?: readonly ResolvedMatch[];
};

/** Raw unvalidated input for `queue add` (D26). */
export type QueueAddInput = {
  /** Positional target URI, share URL, bare ID, or search query. */
  readonly input?: string;
  /** Optional `--type` override (`track` or `episode`). */
  readonly type?: string;
  /** Optional target device ID. */
  readonly deviceId?: string;
};

/** Validated `queue add` input before search or enrichment (D26). */
export type ValidatedQueueAddInput = {
  /** Parsed entity reference. */
  readonly ref: EntityReference;
  /** Target catalog type (`track` or `episode`). */
  readonly searchType: QueueTargetType;
  /** Optional target device ID. */
  readonly deviceId?: string;
};

/** Outbound request payload for `POST /me/player/queue` (D26). */
export type QueueAddRequest = {
  /** Canonical Spotify track or episode URI. */
  readonly uri: string;
  /** Optional target device ID. */
  readonly deviceId?: string;
};

/** Structured output contract for `queue add` with consistent best-effort enrichment (D27, I8). */
export type QueueAddResult = {
  /** Fixed status indicator. */
  readonly status: "added_to_queue";
  /** Canonical Spotify URI appended to the queue. */
  readonly uri: string;
  /** Best-effort enriched item summary list. */
  readonly items?: readonly ItemSummary[];
  /** Search attribution when search-then-act resolved a query. */
  readonly searched?: readonly ResolvedMatch[];
};
