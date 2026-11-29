import type { Result } from "../shared/types.ts";
import type {
  PlaybackError,
  RecentQuery,
  RepeatRequest,
  SeekRequest,
  ShuffleRequest,
  TransferRequest,
  VolumeRequest,
} from "./nouns.ts";

/**
 * Port to fetch raw playback state JSON from `GET /me/player?additional_types=track,episode`
 * (`undefined` on HTTP `204`).
 */
export type GetPlaybackState = () => Promise<Result<unknown, PlaybackError>>;

/**
 * Port to fetch raw currently playing JSON from `GET /me/player/currently-playing?additional_types=track,episode`
 * (`undefined` on HTTP `204`).
 */
export type GetCurrentlyPlaying = () => Promise<Result<unknown, PlaybackError>>;

/** Port to fetch raw devices JSON from `GET /me/player/devices`. */
export type GetDevices = () => Promise<Result<unknown, PlaybackError>>;

/** Port to fetch raw queue JSON from `GET /me/player/queue`. */
export type GetQueue = () => Promise<Result<unknown, PlaybackError>>;

/** Port to fetch raw play history JSON from `GET /me/player/recently-played`. */
export type GetRecentlyPlayed = (query: RecentQuery) => Promise<Result<unknown, PlaybackError>>;

/** Port to pause playback via `PUT /me/player/pause`. */
export type PausePlayback = (deviceId?: string) => Promise<Result<void, PlaybackError>>;

/** Port to skip to the next item via `POST /me/player/next`. */
export type SkipToNext = (deviceId?: string) => Promise<Result<void, PlaybackError>>;

/** Port to skip to the previous item via `POST /me/player/previous`. */
export type SkipToPrevious = (deviceId?: string) => Promise<Result<void, PlaybackError>>;

/** Port to seek within the active item via `PUT /me/player/seek`. */
export type SeekToPosition = (request: SeekRequest) => Promise<Result<void, PlaybackError>>;

/** Port to set playback volume via `PUT /me/player/volume`. */
export type SetVolume = (request: VolumeRequest) => Promise<Result<void, PlaybackError>>;

/** Port to set shuffle mode via `PUT /me/player/shuffle`. */
export type SetShuffle = (request: ShuffleRequest) => Promise<Result<void, PlaybackError>>;

/** Port to set repeat mode via `PUT /me/player/repeat`. */
export type SetRepeat = (request: RepeatRequest) => Promise<Result<void, PlaybackError>>;

/** Port to transfer playback to another device via `PUT /me/player`. */
export type TransferPlayback = (request: TransferRequest) => Promise<Result<void, PlaybackError>>;
