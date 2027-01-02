import type { EffectDrizzleQueryError as QueryFailed } from "drizzle-orm/effect-core/errors";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

/** How many rows a page has. A version can have 1 MiB, and a Durable Object has 128 MiB of memory. */
export const mostInMemory = 10;

/** How long to wait so that a Durable Object answers other requests. Do not wait in a transaction. */
export const pause = "1 millis";

const mostRows = 2000;
const mostBytes = 33_554_432;
const mostBytesWithoutPause = 1_048_576;

const rowIfFull = (
  rows: readonly { readonly row: number }[],
  isFull: boolean
) =>
  Arr.last(rows).pipe(
    Option.filter(() => isFull),
    Option.map(({ row }) => row)
  );

/** Reads page after page, so that only one is in memory. `readAfter` returns the next 10 rows after a row. */
export const inPages = <Row extends { readonly row: number }>(
  readAfter: (after: number) => Effect.Effect<readonly Row[], QueryFailed>,
  start = 0
) =>
  Stream.paginate(start, (after) =>
    Effect.map(
      readAfter(after),
      (rows) => [rows, rowIfFull(rows, rows.length === mostInMemory)] as const
    )
  );

/** Pauses each time it has read more than 1 MiB, because the server answers nobody else meanwhile. Do not use it in a transaction. */
export const withPauses = <Row extends { readonly size: number }, E, R>(
  pages: Stream.Stream<Row, E, R>
) =>
  Stream.mapAccumArrayEffect(
    pages,
    () => 0,
    (before, rows) => {
      const bytes = before + Num.sumAll(Arr.map(rows, ({ size }) => size));

      return bytes > mostBytesWithoutPause
        ? Effect.as(Effect.sleep(pause), [0, rows] as const)
        : Effect.succeed([bytes, rows] as const);
    }
  );

/** Cleans versions until they are 2,000 or have about 32 MiB, because one transaction stops all other requests. `next` is the last row if there can be more. */
export const inOnePortion =
  <Version extends { readonly row: number; readonly size: number }, Cleaned>(
    clean: (version: Version) => Effect.Effect<readonly Cleaned[], QueryFailed>
  ) =>
  (versions: Stream.Stream<Version, QueryFailed>) =>
    versions.pipe(
      Stream.take(mostRows),
      Stream.mapEffect((version) =>
        Effect.map(clean(version), (cleaned) => ({
          cleaned,
          row: version.row,
          size: version.size,
        }))
      ),
      Stream.mapAccum(
        () => 0,
        (before, version) => {
          const bytes = before + version.size;

          return [bytes, [{ ...version, bytes }]] as const;
        }
      ),
      Stream.takeUntil(({ bytes }) => bytes >= mostBytes),
      Stream.runCollect,
      Effect.map((portion) => ({
        cleaned: Arr.flatMap(portion, ({ cleaned }) => cleaned),
        next: rowIfFull(
          portion,
          portion.length === mostRows ||
            Arr.some(portion, ({ bytes }) => bytes >= mostBytes)
        ),
      }))
    );
