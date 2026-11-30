import type { Result } from "../shared/types.ts";
import type { CacheError, MetadataCacheData, StoredCacheRead } from "./nouns.ts";

/** Read and validate the persisted Metadata Cache file from storage (D5, D8, D48). */
export type ReadMetadataCache = () => Promise<StoredCacheRead>;

/** Persist the Metadata Cache atomically with `0o600` permissions inside a `0o700` directory (D8, I4). */
export type WriteMetadataCache = (data: MetadataCacheData) => Promise<Result<void, CacheError>>;

/** Delete the persisted Metadata Cache file idempotently, failing only on OS deletion errors (D8, D48). */
export type DeleteMetadataCache = () => Promise<Result<void, CacheError>>;

/** Return the current Unix timestamp in milliseconds from the Clock port (D8, I4). */
export type Now = () => number;
