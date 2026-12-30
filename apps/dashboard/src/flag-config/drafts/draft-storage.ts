import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Subscription from "effect/ui/Subscription";

import {
  BrowserStorage,
  StorageBlocked,
} from "#dashboard/session/browser-storage.ts";

import { KeptDraftsSchema, keysOf } from "./kept-drafts.ts";

const { value: StoredDraftSchema } = KeptDraftsSchema.fields.stored;

const RecordSchema = Schema.Struct({
  ...StoredDraftSchema.fields,
  changedAt: Schema.DateTimeUtc,
}).pipe(Schema.toCodecJson, Schema.fromJsonString);

const lifetimeOf = (isMissing: boolean) =>
  Duration.fromInputUnsafe(isMissing ? "1 day" : "30 days");

const person = { userId: UserSchema.fields.id };

const use = <A>(run: (storage: Storage) => A) =>
  BrowserStorage.pipe(
    Effect.flatMap(({ storage }) => storage),
    Effect.flatMap((storage) =>
      Effect.try({
        catch: () => new StorageBlocked(),
        try: () => run(storage),
      })
    )
  );

const findKeys = (isWanted: (key: string) => boolean) =>
  use((storage) =>
    Arr.flatMap(Arr.range(0, storage.length), (index) =>
      Arr.filter(Arr.fromNullishOr(storage.key(index)), (key) => isWanted(key))
    )
  );

const remove = (key: string) =>
  use((storage) => {
    storage.removeItem(key);
  });

const removeAll = (isWanted: (key: string) => boolean) =>
  findKeys(isWanted).pipe(
    Effect.flatMap(
      Effect.forEach((key) => remove(key), { concurrency: 1, discard: true })
    ),
    Effect.ignore
  );

const readAt = Effect.fnUntraced(function* (key: string) {
  const now = yield* DateTime.now;
  const text = yield* use((storage) => storage.getItem(key) ?? "");

  const { changedAt, ...draft } =
    yield* Schema.decodeEffect(RecordSchema)(text);

  const isFresh = Duration.isLessThan(
    DateTime.distance(changedAt, now),
    lifetimeOf(draft.isMissing)
  );

  return Option.liftPredicate(draft, () => isFresh);
});

const readAll = Effect.fnUntraced(
  function* (userId: string) {
    const prefix = keysOf(userId).own;
    const keys = yield* findKeys(Str.startsWith(prefix));

    const drafts = yield* Effect.forEach(
      keys,
      (key) =>
        readAt(key).pipe(
          Effect.orElseSucceed(() => Option.none()),
          Effect.tap((draft) =>
            Option.isNone(draft) ? remove(key) : Effect.void
          ),
          Effect.map((draft) => [Str.slice(prefix.length)(key), draft] as const)
        ),
      { concurrency: 1 }
    );

    return Rec.getSomes(Rec.fromEntries(drafts));
  },
  Effect.orElseSucceed(() => ({}))
);

const writeAt = Effect.fnUntraced(function* (
  key: string,
  draft: typeof StoredDraftSchema.Type
) {
  const changedAt = yield* DateTime.now;

  const text = yield* Schema.encodeEffect(RecordSchema)({
    ...draft,
    changedAt,
  });

  yield* use((storage) => {
    storage.setItem(key, text);
  });
});

/** Throws away what the browser has kept for a person. */
export const ForgetDrafts = Command.make(
  "ForgetDrafts",
  { args: person },
  ({ userId }) =>
    Effect.as(removeAll(Str.startsWith(keysOf(userId).own)), Component.noop)
);

/** Writes the drafts, and removes the places that have none. The result has only those that worked, because the storage can be full or blocked. */
export const KeepDrafts = Command.make(
  "KeepDrafts",
  {
    args: {
      drafts: Schema.Record(Schema.String, Schema.Option(StoredDraftSchema)),
      ...person,
    },
  },
  ({ drafts, userId }) =>
    Effect.map(
      Effect.filter(Rec.toEntries(drafts), ([place, draft]) => {
        const key = `${keysOf(userId).own}${place}`;

        return draft.pipe(
          Option.match({
            onNone: () => remove(key),
            onSome: (known) => writeAt(key, known),
          }),
          Effect.isSuccess
        );
      }),
      Rec.fromEntries
    )
);

/**
 * Sends what the browser keeps for the person who is signed in: at the start, whenever another tab
 * has changed it, and when the browser shows a page from its memory again, which has not heard of
 * that. The start throws away what the browser has of everybody else. Drafts that this version
 * cannot read, that nobody has changed for 30 days, or whose flag has been missing for a day are
 * left out and removed.
 */
export const keptDrafts = <M>(
  userId: (typeof UserSchema.Type)["id"],
  toMessage: (drafts: (typeof KeptDraftsSchema.Type)["stored"]) => M
) =>
  Subscription.make("KeptDrafts", userId, () =>
    Effect.map(BrowserStorage, ({ events }) =>
      Stream.fromEventListener<StorageEvent>(events, "storage").pipe(
        Stream.filter(
          ({ key }) => key === null || Str.startsWith(keysOf(userId).own)(key)
        ),
        Stream.merge(
          Stream.fromEventListener<PageTransitionEvent>(
            events,
            "pageshow"
          ).pipe(Stream.filter(({ persisted }) => persisted))
        ),
        Stream.merge(Stream.fromEffect(removeAll(keysOf(userId).isOfOthers)))
      )
    ).pipe(
      Stream.unwrap,
      Stream.mapEffect(() => readAll(userId)),
      Stream.map(toMessage)
    )
  );
