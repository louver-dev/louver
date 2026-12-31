import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { openStorage } from "./browser-storage.ts";

const RecordSchema = Schema.fromJsonString(
  Schema.Record(Schema.String, Schema.Json)
);

/** The drafts that the browser keeps, by the names of their places. */
export const storedDrafts = Effect.gen(function* () {
  const storage = yield* openStorage;

  const keys = Arr.flatMap(Arr.range(0, storage.length), (index) =>
    Arr.fromNullishOr(storage.key(index))
  );

  return yield* Effect.forEach(
    keys,
    (key) =>
      Schema.decodeEffect(RecordSchema)(storage.getItem(key) ?? "").pipe(
        Effect.map((record) => ({ key, record }))
      ),
    { concurrency: 1 }
  );
});

/** Keeps a draft in the browser, as a tab writes it. */
export const storeDraft = Effect.fnUntraced(function* (
  key: string,
  record: typeof RecordSchema.Type
) {
  const storage = yield* openStorage;
  const text = yield* Schema.encodeEffect(RecordSchema)(record);

  storage.setItem(key, text);
});

/** Says in the browser that every draft is of something that is gone, as a tab of an earlier version does. */
export const callGone = Effect.gen(function* () {
  const drafts = yield* storedDrafts;

  yield* Effect.forEach(
    drafts,
    ({ key, record }) => storeDraft(key, { ...record, isMissing: true }),
    { concurrency: 1, discard: true }
  );
});
