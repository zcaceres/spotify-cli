import type { Result } from "../shared/types.ts";
import type { PlaybackError, RecentQuery } from "./nouns.ts";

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
