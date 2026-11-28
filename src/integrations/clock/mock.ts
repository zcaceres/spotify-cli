import { err, ok, type Result } from "../../shared/types.ts";

/**
 * The port every context that needs the time declares.
 *
 * @returns The current timestamp as a `Date`.
 */
export type Now = () => Date;

/**
 * A duration in milliseconds accepted by {@link ClockMock.advance}.
 */
export type Duration = { readonly ms: number };

/**
 * The world's clock. Time only moves when a scenario moves it (`clock advance 14d`), so every run of a scenario sees
 * the same times.
 */
export type ClockMock = {
  /** Returns a copy of the current simulated time. */
  now: Now;
  /** Advances the clock by `duration` and returns the new time. */
  advance: (duration: Duration) => Date;
  /** Sets the clock to an exact timestamp and returns the new time. */
  set: (to: Date) => Date;
};

/** Where every harness session starts. */
export const startOfTime: Date = new Date("2026-01-05T09:00:00.000Z");

/**
 * Create an in-memory controllable clock mock for the harness and tests.
 *
 * @param start - Initial timestamp (defaults to {@link startOfTime}).
 * @returns A {@link ClockMock} instance.
 */
export const createClockMock = (start: Date = startOfTime): ClockMock => {
  let current = new Date(start);
  return {
    now: () => new Date(current),
    advance: ({ ms }) => {
      current = new Date(current.getTime() + ms);
      return new Date(current);
    },
    set: (to) => {
      current = new Date(to);
      return new Date(current);
    },
  };
};

const unitMs: Readonly<Record<string, number>> = { m: 60_000, h: 3_600_000, d: 86_400_000 };

/**
 * Parse a compact duration string such as `30m`, `3h`, or `14d`.
 *
 * @param input - Raw duration token.
 * @returns A {@link Result} holding the parsed {@link Duration} or an error message.
 */
export const parseDuration = (input: string): Result<Duration, string> => {
  const [, amount, unit] = /^(\d+)([mhd])$/.exec(input) ?? [];
  const perUnit = unit === undefined ? undefined : unitMs[unit];
  if (amount === undefined || perUnit === undefined) return err(`not a duration: "${input}" (try 30m, 3h or 14d)`);
  return ok({ ms: Number(amount) * perUnit });
};
