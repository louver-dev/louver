import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import type { openApp } from "#test/setup/browser.ts";

import { openStorage } from "./browser-storage.ts";

const isChange = Predicate.or(
  Predicate.isTagged("SubscriptionStarted"),
  Predicate.isTagged("SubscriptionStopped")
);

/** Says when the page `app` started and stopped to warn a person who leaves it. */
export const warningsOf = (app: Effect.Success<typeof openApp>) =>
  Arr.map(
    Arr.filter(
      app.root.log(),
      (entry) => isChange(entry) && entry.name === "WarnBeforeLeaving"
    ),
    ({ _tag }) => _tag
  );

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

/** Keeps the draft of the first flag for the `count` flags after it too. Its own draft is the last one. */
export const copyDraft = Effect.fnUntraced(function* (count: number) {
  const drafts = yield* storedDrafts;
  const storage = yield* openStorage;

  storage.clear();

  yield* Effect.forEach(
    Arr.cartesian(drafts, [...Arr.range(2, count + 1), 1]),
    ([{ key, record }, number]) =>
      storeDraft(Str.replace(flagOf(1).id, flagOf(number).id)(key), record),
    { concurrency: 1, discard: true }
  );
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
