/**
 * Pure domain verbs for the Playback bounded context (`src/playback/`).
 *
 * Re-exports all response-parsing, transport-validation, and play/queue-request verbs from private sub-modules
 * behind this public contract.
 *
 * @module
 */

export { parseCurrentlyPlaying, parseDevices, parsePlaybackState, parsePlayHistory, parseQueue } from "./_parse.ts";
export { buildPlayRequest, validatePlayInput, validateQueueAddInput } from "./_play.ts";
export {
  classifyPlaybackError,
  validateRecentQuery,
  validateRepeat,
  validateSeek,
  validateShuffle,
  validateTransfer,
  validateVolume,
} from "./_transport.ts";
