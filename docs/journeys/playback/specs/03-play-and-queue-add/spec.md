# Slice 03: Entity Resolution, `play` & `queue add`

Part of the [Playback plan](../../plan.md). Decisions referenced as D# / U# / I# are in
[`REQUIREMENTS.md`](../../../../../REQUIREMENTS.md). Builds on [Slice 02](../02-transport-and-transfer/spec.md).

Covers [acceptance criteria](../../acceptance-criteria.md) PB-5, PB-6, PB-7, and PB-11.

## Goal

Add the shared `Entity Reference` parser (`src/shared/entity.ts`) supporting canonical `spotify:` URIs, legacy
`spotify:user:<user>:playlist:<id>` URIs, `https://open.spotify.com/<type>/<id>` share URLs, 22-character base-62 IDs,
and natural-language queries, and wire `play` and `queue-add` in `src/playback/` and the harness. Prove automatic
context vs single-item routing (`D25`), episode parity (`D26`), fail-fast client-side validation (`I3`, `D30`),
zero-match `NOT_FOUND` handling (`D7`, `I3`), and consistent best-effort enrichment with `searched` reporting across
all input forms (`D10`, `D12`, `D27`, `I8`).

**Done when:** the tests below pass, and `scenarios/playback/03-play-and-queue-add.txt` replays cleanly
(`bun run harness run scenarios/playback/03-play-and-queue-add.txt`).

## Scope

**In:**
- `src/shared/entity.ts` (and `src/shared/entity.test.ts`): shared `EntityType`, `EntityReference`, `ItemSummary`,
  `ResolvedMatch`, and pure `parseEntityReference(raw)` returning `Result`.
- `src/playback/nouns.ts`: add `PlayTargetType`, `QueueTargetType`, `PlayInput`, `ValidatedPlayInput`, `PlayRequest`,
  `PlayResult`, `QueueAddInput`, `ValidatedQueueAddInput`, `QueueAddRequest`, `QueueAddResult`.
- `src/playback/verbs.ts`: add pure verbs `validatePlayInput`, `buildPlayRequest`, and `validateQueueAddInput`.
- `src/playback/ports.ts`: add `StartPlayback`, `AddToQueue`, `SearchTopItem`, `LookupItemSummary`.
- `src/playback/format.ts`: add `formatPlayResult` and `formatQueueAddResult` (JSON and `--text` parity).
- `src/integrations/spotify-api/mock.ts`: implement `startPlayback`, `addToQueue`, `searchTopItem`,
  `lookupItemSummary`, `queueSearchEmpty()`, and `queueLookupFail()`, recording outbound `PUT /me/player/play` and
  `POST /me/player/queue` payloads in `lastQuery()`.
- Harness commands (`cli/commands/playback.ts`, `cli/commands/spotify.ts`, `cli/commands/index.ts`): `play`,
  `queue-add`, `spotify search-empty`, and `spotify lookup-fail`.

**Out:**
- Production CLI wiring (`src/commands/player.ts`, `src/commands/index.ts`, `src/formatters.ts`, `src/parse.ts`,
  `src/identify.ts`, `src/resolve.ts`, `src/errors.ts`, `src/api/player.ts`) (Slice 04).

## Vocabulary

The Terminology this slice uses.

- **Track**, **Album**, **Artist**, **Playlist**, **Show / Episode**, **Entity Reference** *(derived)*, **Resolved Match** *(derived)*, **Item Summary**, **play**, **add to queue**

## What it reads and writes

| Payload | Shape |
|---|---|
| `EntityType` | `"track" \| "album" \| "artist" \| "playlist" \| "show" \| "episode" \| "audiobook"` |
| `EntityReference` | `{ readonly kind: "uri"; readonly type: EntityType; readonly id: string; readonly uri: string } \| { readonly kind: "id"; readonly id: string } \| { readonly kind: "query"; readonly query: string }` |
| `ItemSummary` | Discriminated union for `track`, `episode`, `album`, `artist`, `playlist`, `show` summaries |
| `ResolvedMatch` | `{ readonly query: string; readonly match: ItemSummary }` |
| `PlayRequest` | `{ readonly deviceId?: string; readonly contextUri?: string; readonly uris?: readonly string[]; readonly offset?: { readonly position: number }; readonly positionMs?: number }` |
| `PlayResult` | `{ readonly status: "playing"; readonly uri?: string; readonly items?: readonly ItemSummary[]; readonly searched?: readonly ResolvedMatch[] }` |
| `QueueAddRequest` | `{ readonly uri: string; readonly deviceId?: string }` |
| `QueueAddResult` | `{ readonly status: "added_to_queue"; readonly uri: string; readonly items?: readonly ItemSummary[]; readonly searched?: readonly ResolvedMatch[] }` |

## Verbs (`src/shared/entity.ts` & `src/playback/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `parseEntityReference(raw)` | Trims input; accepts `spotify:<type>:<id>`, legacy `spotify:user:<user>:playlist:<id>` (normalized to `spotify:playlist:<id>`), `https://open.spotify.com/<type>/<id>` (optional `/intl-xx/` & query), 22-char base-62 bare ID, or query; rejects malformed `spotify:` URIs and `open.spotify.com` URLs (D7, I3). | `Input cannot be empty` / `Malformed Spotify URI: <raw>` / `Malformed Spotify URL: <raw>` |
| `validatePlayInput(input)` | Rejects combining target with `--context`; validates strict non-negative `--offset` and `--position`; rejects `--offset` or `--type` on bare resume; validates `--type` (`track\|album\|artist\|playlist\|show\|episode`, default `track`); parses target via `parseEntityReference`; rejects `audiobook` URI and track/episode under explicit `--context` (D7, D25, D30, I3, I7). | `INVALID_ARGUMENT`: `Cannot specify both a target URI and --context` / `--offset must be a non-negative integer` / `--position must be a non-negative integer` / `--offset requires a target URI or --context` / `--type requires a target to play` / `Invalid --type: <val>. Must be one of: track, album, artist, playlist, show, episode` / `Cannot play audiobook URI directly` / `--context requires an album, playlist, artist, or show URI` / `--context with a bare ID or query requires --type album, playlist, artist, or show` / *(entity parser error)* |
| `buildPlayRequest(validated, resolved)` | Routes `track`/`episode` to `uris: [uri]` and `album`/`playlist`/`artist`/`show` to `contextUri: uri`, attaching `deviceId`, `offset`, `positionMs` when present (D25). | *(pure builder, never fails)* |
| `validateQueueAddInput(input)` | Requires non-empty target; validates optional `--type` (`track\|episode`, default `track`); parses target via `parseEntityReference`; rejects container/other URI types (`album`, `playlist`, `artist`, `show`, `audiobook`) client-side (D7, D26, I3). | `INVALID_ARGUMENT`: `Usage: spotify queue add <uri>` / `Invalid --type for queue add: <val>. Must be track or episode` / `queue add only supports track and episode URIs, got <type>` / *(entity parser error)* |

## Queries (`src/playback/queries.ts`)

No derived queries in Slice 03.

## Harness

| Command | Kind | What it does |
|---|---|---|
| `play [<input>] [--uri <uri>] [--context <uri>] [--type <type>] [--device <id>] [--offset <n>] [--position <ms>] [--text[=true\|false]]` | domain | Validates via `validatePlayInput`, resolves via `SearchTopItem` (on query, failing with `NOT_FOUND` on 0 matches) and best-effort `LookupItemSummary`, calls `StartPlayback`, and prints `formatPlayResult`. |
| `queue-add <input> [--type <track\|episode>] [--device <id>] [--text[=true\|false]]` | domain | Validates via `validateQueueAddInput`, resolves via `SearchTopItem` (on query, failing with `NOT_FOUND` on 0 matches) and best-effort `LookupItemSummary`, calls `AddToQueue`, and prints `formatQueueAddResult`. |
| `spotify search-empty` | world | Makes the next catalog search return 0 matches. |
| `spotify lookup-fail` | world | Makes the next metadata enrichment lookup fail (testing best-effort fallback per D27). |

## Placeholders

None — all entity resolution, `play`, `queue add`, and enrichment rules are decided (`D7`, `D10`, `D12`, `D25`, `D26`, `D27`, `D30`).

## Tests

- **Example tests** (`src/shared/entity.test.ts` & `src/playback/playback.test.ts`): pure given/when/then tests for `parseEntityReference` (all URI/URL/legacy/ID/query/malformed cases), `validatePlayInput`, `buildPlayRequest`, `validateQueueAddInput`, `formatPlayResult`, and `formatQueueAddResult`.
- **Scenario:** `scenarios/playback/03-play-and-queue-add.txt`.
