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
export type TrackItem = {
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
export type EpisodeItem = {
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

/** Any playable catalog item returned by playback endpoints (D2, D26, I2). */
export type PlayableItem = TrackItem | EpisodeItem;

/** Container context (album, playlist, artist, or show) currently playing. */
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

/** Currently playing summary from `GET /me/player/currently-playing` (D28). */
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
  readonly track: TrackItem;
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

/** Structured error codes emitted by the `src/playback/` domain core. */
export type PlaybackErrorCode = "INVALID_ARGUMENT" | "API_ERROR";

/** Structured failure returned by playback domain verbs (D13, D30). */
export type PlaybackError = {
  /** CLI exit code (`1` args, `3` API). */
  readonly exitCode: 1 | 3;
  /** Machine-readable error code. */
  readonly code: PlaybackErrorCode;
  /** Human-readable error explanation. */
  readonly message: string;
};
