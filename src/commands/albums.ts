/**
 * CLI command handlers for album operations.
 *
 * Delegates to the functional-DDD catalog handlers in {@link ./catalog.ts}.
 *
 * @module
 */

export {
  albumCommand,
  albumTracksCommand,
  removeAlbumsCommand,
  saveAlbumsCommand,
  savedAlbumsCommand,
} from "./catalog.ts";
