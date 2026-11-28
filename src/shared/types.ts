/**
 * What a verb or a port returns instead of throwing.
 *
 * @typeParam T - Success payload type.
 * @typeParam E - Error payload type.
 */
export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

/**
 * Construct a successful {@link Result}.
 *
 * @param value - The success value.
 * @returns An ok result wrapping `value`.
 */
export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });

/**
 * Construct a failed {@link Result}.
 *
 * @param error - The failure reason.
 * @returns An error result wrapping `error`.
 */
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

/**
 * A value of `T` that is also known to be a `Kind`, so one kind can't be passed for another:
 * `Nominal<string, "TrackId">` is a string, but a plain string isn't a `TrackId`.
 *
 * @typeParam T - Underlying primitive or object type.
 * @typeParam Kind - Unique nominal tag name.
 */
export type Nominal<T, Kind extends string> = T & { readonly __nominal: Kind };

/*
 * Ids, one type per noun in REQUIREMENTS.md → Terminology, each with a constructor of the same name. Make one only
 * where a string is known to be that id: assigned by a mock or an external system, parsed at the edge, or in fixtures
 * and tests.
 *
 *   export type TrackId = Nominal<string, "TrackId">;
 *   export const TrackId = (id: string): TrackId => id as TrackId;
 */
