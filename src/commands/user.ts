/**
 * CLI command handlers for user profile, top items, and follow operations.
 *
 * Delegates to the functional-DDD catalog handlers in `src/commands/catalog.ts`.
 *
 * @module
 */

export { followCommand, followingCommand, meCommand, topCommand, unfollowCommand } from "./catalog.ts";
