/**
 * Per-command text formatters for `--text` output mode.
 *
 * Re-exports all domain-grouped formatters under `src/formatters/`.
 *
 * @module
 */

export {
  formatAuthStatus,
  formatCacheClear,
  formatCacheStatus,
  formatLogin,
  formatLogout,
} from "./formatters/auth-cache.ts";
export {
  formatAlbum,
  formatAlbumRemove,
  formatAlbumSave,
  formatAlbumTracks,
  formatArtist,
  formatArtistAlbums,
  formatAudiobook,
  formatAudiobookChapters,
  formatAudioFeatures,
  formatEpisode,
  formatFollow,
  formatFollowing,
  formatLibraryMutation,
  formatMe,
  formatRecommendations,
  formatSavedAlbums,
  formatSavedAudiobooks,
  formatSavedEpisodes,
  formatSavedShows,
  formatSavedTracks,
  formatSearch,
  formatShow,
  formatShowEpisodes,
  formatTop,
  formatTrack,
  formatTrackRemove,
  formatTrackSave,
  formatUnfollow,
} from "./formatters/catalog.ts";
export { formatCommandHelp, formatHelp, formatVersion } from "./formatters/help.ts";
export {
  formatDevices,
  formatNext,
  formatNow,
  formatPause,
  formatPlay,
  formatPlaybackState,
  formatPrev,
  formatQueue,
  formatQueueAdd,
  formatRecent,
  formatRepeat,
  formatSeek,
  formatShuffle,
  formatTransfer,
  formatVolume,
} from "./formatters/playback.ts";
export {
  formatPlaylist,
  formatPlaylistAdd,
  formatPlaylistCreate,
  formatPlaylistItems,
  formatPlaylistRemove,
  formatPlaylistReplace,
  formatPlaylists,
  formatPlaylistUpdate,
} from "./formatters/playlists.ts";
