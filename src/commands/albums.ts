/**
 * CLI command handlers for album operations.
 *
 * Delegates to the functional-DDD catalog handlers in `src/commands/catalog.ts`.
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
