/**
 * Internal fixture data for the in-memory Spotify Web API mock (`src/integrations/spotify-api/mock.ts`).
 *
 * @internal
 * @module
 */

import type { PlayTargetType } from "../../playback/nouns.ts";
import type { ItemSummary } from "../../shared/entity.ts";

/** @internal */
export const FIXTURE_TRACK_1 = {
  type: "track",
  id: "4cOdK2wGLETKBW3PvgPWqT",
  uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
  name: "Never Gonna Give You Up",
  artists: [{ name: "Rick Astley" }],
  album: { name: "Whenever You Need Somebody" },
  duration_ms: 213573,
} as const;

/** @internal */
export const FIXTURE_TRACK_2 = {
  type: "track",
  id: "2WfaOiMkCvy7F5fcp2zZ8L",
  uri: "spotify:track:2WfaOiMkCvy7F5fcp2zZ8L",
  name: "Take On Me",
  artists: [{ name: "a-ha" }],
  album: { name: "Hunting High and Low" },
  duration_ms: 225280,
} as const;

/** @internal */
export const FIXTURE_EPISODE_1 = {
  type: "episode",
  id: "512ojhOuo1ktJprKbVcKyQ",
  uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
  name: "Episode 1: Distributed Systems",
  show: { name: "Systems Podcast" },
  duration_ms: 1800000,
} as const;

/** @internal */
export const FIXTURE_DEVICE_MAC = {
  id: "dev_macbook",
  name: "MacBook Pro",
  type: "Computer",
  is_active: true,
  is_restricted: false,
  volume_percent: 75,
} as const;

/** @internal */
export const FIXTURE_DEVICE_PHONE = {
  id: "dev_phone",
  name: "iPhone",
  type: "Smartphone",
  is_active: false,
  is_restricted: true,
  volume_percent: null,
} as const;

/** @internal */
export const FIXTURE_CATALOG: Readonly<
  Record<PlayTargetType, Extract<ItemSummary, { readonly type: PlayTargetType }>>
> = {
  track: {
    type: "track",
    id: "4cOdK2wGLETKBW3PvgPWqT",
    name: "Never Gonna Give You Up",
    artist: "Rick Astley",
    album: "Whenever You Need Somebody",
  },
  episode: {
    type: "episode",
    id: "512ojhOuo1ktJprKbVcKyQ",
    name: "Episode 1: Distributed Systems",
    show: "Systems Podcast",
  },
  album: {
    type: "album",
    id: "4aawyAB9vmqN3uQ7FjRGTy",
    name: "Global Warming",
    artist: "Pitbull",
  },
  playlist: {
    type: "playlist",
    id: "37i9dQZF1DXcBWIGoYBM5M",
    name: "Today's Top Hits",
    owner: "Spotify",
  },
  show: {
    type: "show",
    id: "4rOoJ6Egrf8K2IrywzwOMk",
    name: "Systems Podcast",
    publisher: "Systems Media",
  },
  artist: {
    type: "artist",
    id: "0gxyHStUsqpMadRV0Di1Qt",
    name: "Rick Astley",
  },
};

/** @internal */
export const CATALOG_TRACK_DETAIL = {
  id: "4cOdK2wGLETKBW3PvgPWqT",
  uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
  name: "Never Gonna Give You Up",
  artists: [{ name: "Rick Astley" }],
  album: { name: "Whenever You Need Somebody" },
  duration_ms: 213573,
  explicit: false,
  track_number: 1,
  disc_number: 1,
} as const;

/** @internal */
export const CATALOG_ALBUM_DETAIL = {
  id: "4aawyAB9vmqN3uQ7FjRGTy",
  uri: "spotify:album:4aawyAB9vmqN3uQ7FjRGTy",
  name: "Whenever You Need Somebody",
  artists: [{ name: "Rick Astley" }],
  album_type: "album",
  release_date: "1987-11-16",
  total_tracks: 10,
} as const;

/** @internal */
export const CATALOG_ALBUM_TRACKS = [
  {
    id: "4cOdK2wGLETKBW3PvgPWqT",
    uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
    name: "Never Gonna Give You Up",
    artists: [{ name: "Rick Astley" }],
    duration_ms: 213573,
    track_number: 1,
    disc_number: 1,
    explicit: false,
  },
  {
    id: "6rqhFgbbKwnb9MLmUQDhG6",
    uri: "spotify:track:6rqhFgbbKwnb9MLmUQDhG6",
    name: "Together Forever",
    artists: [{ name: "Rick Astley" }],
    duration_ms: 205000,
    track_number: 2,
    disc_number: 1,
    explicit: false,
  },
] as const;

/** @internal */
export const CATALOG_ARTIST_DETAIL = {
  id: "0gxyHStUsqpMadRV0Di1Qt",
  uri: "spotify:artist:0gxyHStUsqpMadRV0Di1Qt",
  name: "Rick Astley",
  genres: ["pop", "synth-pop"],
  followers: { total: 5100000 },
} as const;

/** @internal */
export const CATALOG_ARTIST_ALBUMS = [
  CATALOG_ALBUM_DETAIL,
  {
    id: "2noRn2Aes5aoNVsU6iWThc",
    uri: "spotify:album:2noRn2Aes5aoNVsU6iWThc",
    name: "Together Forever",
    artists: [{ name: "Rick Astley" }],
    album_type: "single",
    release_date: "1988-02-01",
    total_tracks: 2,
  },
] as const;

/** @internal */
export const CATALOG_SEARCH_PLAYLIST = {
  id: "37i9dQZF1DXcBWIGoYBM5M",
  uri: "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M",
  name: "Today's Top Hits",
  owner: { display_name: "Spotify" },
  items: { total: 2 },
} as const;

/** @internal */
export const CATALOG_SHOW_DETAIL = {
  id: "4rOoJ6Egrf8K2IrywzwOMk",
  uri: "spotify:show:4rOoJ6Egrf8K2IrywzwOMk",
  name: "Systems Podcast",
  publisher: "Systems Media",
  description: "Deep dives into distributed systems",
  total_episodes: 10,
  explicit: false,
} as const;

/** @internal */
export const CATALOG_EPISODE_DETAIL = {
  id: "512ojhOuo1ktJprKbVcKyQ",
  uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
  name: "Episode 1: Distributed Systems",
  show: { name: "Systems Podcast" },
  description: "Consensus protocols explained",
  duration_ms: 1800000,
  release_date: "2026-01-10",
  explicit: false,
} as const;

/** @internal */
export const CATALOG_SHOW_EPISODES = [
  {
    id: "512ojhOuo1ktJprKbVcKyQ",
    uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
    name: "Episode 1: Distributed Systems",
    description: "Consensus protocols explained",
    duration_ms: 1800000,
    release_date: "2026-01-10",
    explicit: false,
  },
  {
    id: "6b7c8d9e0f1a2b3c4d5e6f",
    uri: "spotify:episode:6b7c8d9e0f1a2b3c4d5e6f",
    name: "Episode 2: Storage Engines",
    description: "LSM trees and B-trees",
    duration_ms: 2100000,
    release_date: "2026-01-17",
    explicit: false,
  },
] as const;

/** @internal */
export const CATALOG_AUDIOBOOK_DETAIL = {
  id: "7iHfbu1YPACw6oZPAFJtqe",
  uri: "spotify:audiobook:7iHfbu1YPACw6oZPAFJtqe",
  name: "Designing Data-Intensive Applications",
  authors: [{ name: "Martin Kleppmann" }],
  narrators: [{ name: "Alex Reader" }],
  publisher: "O'Reilly Media",
  description: "Reliable, scalable, and maintainable systems",
  total_chapters: 12,
  explicit: false,
} as const;

/** @internal */
export const CATALOG_AUDIOBOOK_CHAPTERS = [
  {
    id: "0D5wENdkdwbqlrHoaJ9g29",
    uri: "spotify:chapter:0D5wENdkdwbqlrHoaJ9g29",
    name: "Chapter 1: Reliable, Scalable, and Maintainable Applications",
    chapter_number: 1,
    description: "Overview",
    duration_ms: 2700000,
    release_date: "2017-03-16",
    explicit: false,
  },
  {
    id: "1E6xFOelecxrmsIpbK0h30",
    uri: "spotify:chapter:1E6xFOelecxrmsIpbK0h30",
    name: "Chapter 2: Data Models and Query Languages",
    chapter_number: 2,
    description: "Relational vs document models",
    duration_ms: 3000000,
    release_date: "2017-03-16",
    explicit: false,
  },
] as const;

/** @internal */
export const CATALOG_USER_PROFILE = {
  id: "jane_listener",
  uri: "spotify:user:jane_listener",
  display_name: "Jane Listener",
  email: "jane@example.com",
  country: "US",
  product: "premium",
  followers: { total: 42 },
} as const;

/** @internal */
export const CATALOG_AUDIO_FEATURES = {
  id: "4cOdK2wGLETKBW3PvgPWqT",
  uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
  danceability: 0.72,
  energy: 0.94,
  valence: 0.91,
  tempo: 113.3,
  loudness: -11.9,
  key: 1,
  mode: 1,
  acousticness: 0.12,
  instrumentalness: 0,
  liveness: 0.15,
  speechiness: 0.04,
  duration_ms: 213573,
  time_signature: 4,
} as const;

/** @internal */
export const SAVED_TIMESTAMP = "2026-01-05T08:45:00Z";
