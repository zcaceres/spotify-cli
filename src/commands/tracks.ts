/**
 * CLI command handlers for track operations.
 *
 * Delegates to the functional-DDD catalog handlers in `src/commands/catalog.ts`.
 *
 * @module
 */

export {
  audioFeaturesCommand,
  recommendationsCommand,
  removeTracksCommand,
  savedTracksCommand,
  saveTracksCommand,
  trackCommand,
  trackFindCommand,
} from "./catalog.ts";
