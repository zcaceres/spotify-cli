import type { Result } from "../shared/types.ts";
import type { HttpError, RawHttpResponse } from "./nouns.ts";

/** Port to wait for `ms` milliseconds between HTTP 429 retry attempts. */
export type Sleep = (ms: number) => Promise<void>;

/** Port to send a single authenticated HTTP request to the Spotify Web API. */
export type SendHttpRequest = (accessToken: string, path: string) => Promise<Result<RawHttpResponse, HttpError>>;
