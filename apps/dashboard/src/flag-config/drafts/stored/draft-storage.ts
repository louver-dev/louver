import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Subscription from "effect/ui/Subscription";

import { KeptDraftsSchema } from "#dashboard/flag-config/drafts/kept-drafts.ts";
import {
  BrowserStorage,
  StorageBlocked,
} from "#dashboard/session/browser-storage.ts";

import {
  SignOutSchema,
  isForgotten,
  keysOf,
  readDraft,
  writtenDraft,
} from "./draft-text.ts";

const { value: StoredDraftSchema } = KeptDraftsSchema.fields.stored;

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

const allKeys = (storage: Storage) =>
  Arr.flatMap(Arr.range(0, storage.length), (index) =>
    Arr.fromNullishOr(storage.key(index))
  );

const remove = (key: string) =>
  use((storage) => {
    storage.removeItem(key);
  });

const removeAll = (
  isWanted: (stored: { readonly key: string; readonly text: string }) => boolean
) =>
  use((storage) => {
    const wanted = Arr.filter(allKeys(storage), (key) =>
      isWanted({ key, text: storage.getItem(key) ?? "" })
    );

    for (const key of wanted) {
      storage.removeItem(key);
    }
  }).pipe(Effect.ignore);

const readAt = Effect.fnUntraced(function* (key: string) {
  const now = yield* DateTime.now;
  const text = yield* use((storage) => storage.getItem(key) ?? "");

  return readDraft(text, now);
});

const readAll = Effect.fnUntraced(
  function* (userId: string) {
    const prefix = keysOf(userId).own;

    const keys = yield* use((storage) =>
      Arr.filter(allKeys(storage), Str.startsWith(prefix))
    );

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

  const text = yield* Effect.fromOption(writtenDraft(draft, changedAt));

  yield* use((storage) => {
    storage.setItem(key, text);
  });
});

/** Throws away what the browser has kept for a person whose session is over. With a `signOut`, the browser keeps what another tab has changed since then. */
export const ForgetDrafts = Command.make(
  "ForgetDrafts",
  {
    args: {
      signOut: Schema.Option(SignOutSchema),
      userId: Schema.Option(person.userId),
    },
  },
  ({ signOut, userId }) =>
    removeAll((stored) =>
      Option.exists(userId, (owner) => isForgotten(stored, { owner, signOut }))
    ).pipe(Effect.as(Component.noop))
);

/**
 * Writes the drafts, and removes the places that have none. The result has only those that worked,
 * because the storage can be full or blocked.
 */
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
 * cannot read, or that nobody has changed for 30 days, are left out and removed.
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
        Stream.merge(
          Stream.fromEffect(
            removeAll(({ key }) => keysOf(userId).isOfOthers(key))
          )
        )
      )
    ).pipe(
      Stream.unwrap,
      Stream.mapEffect(() => readAll(userId)),
      Stream.map(toMessage)
    )
  );
