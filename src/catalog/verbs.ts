/**
 * Pure domain verbs for the Catalog & Library bounded context (`src/catalog/`).
 *
 * Re-exports all validation and response-parsing verbs from private sub-modules behind this public contract.
 *
 * @module
 */

export {
  parseAlbum,
  parseAlbumTracks,
  parseArtist,
  parseArtistAlbums,
  parseAudiobook,
  parseAudiobookChapters,
  parseEpisode,
  parseShow,
  parseShowEpisodes,
  parseTrack,
} from "./_parse-entities.ts";
export {
  parseFollowedArtists,
  parseSavedAlbums,
  parseSavedAudiobooks,
  parseSavedEpisodes,
  parseSavedShows,
  parseSavedTracks,
} from "./_parse-library.ts";
export { parseSearchResults } from "./_parse-search.ts";
export {
  parseAudioFeatures,
  parseRecommendations,
  parseTopItems,
  parseUserProfile,
} from "./_parse-user.ts";
export {
  chunkLibraryUris,
  dedupeLibraryItems,
  parseCatalogBatchLines,
  validateArtistAlbumGroups,
  validateCatalogPagination,
  validateCatalogTarget,
  validateFollowingPagination,
  validateLibraryInputs,
  validateRecommendationsInput,
  validateSearchInput,
  validateTopInput,
  validateTrackFindInput,
} from "./_validate.ts";
