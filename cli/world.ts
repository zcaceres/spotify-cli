import { type ClockMock, createClockMock } from "../src/integrations/clock/mock.ts";

/**
 * The outside world, as the harness plays it: one in-memory mock per external system, each in
 * `src/integrations/<system>/mock.ts`, starting from its fixtures. Contexts never see the world;
 * a command hands each verb or query only the ports and payloads it needs.
 */
export type World = {
  /** Controllable clock mock. */
  readonly clock: ClockMock;
};

/**
 * Create a fresh harness {@link World} initialized to its fixtures.
 *
 * @returns A new {@link World} instance.
 */
export const createWorld = (): World => ({
  clock: createClockMock(),
});
