import type { ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import { SamePageSchema } from "@louver/contracts/list/answer";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { mentionedPeople } from "#server/audit/mentioned-people.ts";
import type { MentionsOf } from "#server/audit/mentioned-people.ts";
import { requireVisible } from "#server/project/access.ts";

import { digestMaker } from "./digest.ts";
import type { ItemMemory } from "./remember-items.ts";

/** Reads the items of a project for a caller, and the version of the project that they are from or a later state. It fails with `ProjectNotFound` if the caller has no role in the project. */
export const visibleItems = <Item>({
  latest,
}: ItemMemory<Item, EffectDrizzleQueryError | ProjectNotFound>) =>
  Effect.fnUntraced(function* (projectId: ProjectId) {
    yield* requireVisible(projectId);

    return yield* latest(projectId).pipe(
      Effect.catchTag("EffectDrizzleQueryError", Effect.die)
    );
  });

/**
 * Answers a question about the item that has a key: `found` makes the answer with what `shownOf`
 * shows of the item and the `people` that `idsIn` finds in it, and `none` the one without an item.
 * With the digest of the last answer as `known`, the answer is `Same` if that one is still right.
 * `read` is a reader from `visibleItems`.
 */
export const itemByKey = Effect.fnUntraced(function* <
  Item extends { readonly key: EntityKey },
  Shown,
  Encoded,
  Found,
  None,
>({
  found,
  idsIn,
  none,
  read,
  shown,
  shownOf,
}: {
  readonly found: (
    item: Shown,
    about: {
      readonly digest: string;
      readonly people: typeof MentionedPeopleSchema.Type;
      readonly version: string;
    }
  ) => Found;
  readonly idsIn: MentionsOf<Item>;
  readonly none: (about: { readonly version: string }) => None;
  readonly read: ReturnType<typeof visibleItems<Item>>;
  readonly shown: Schema.Codec<Shown, Encoded>;
  readonly shownOf: (item: Item) => Shown;
}) {
  const peopleIn = yield* mentionedPeople(idsIn);

  const digestOf = (yield* digestMaker)(
    Schema.Struct({ item: shown, people: MentionedPeopleSchema })
  );

  return Effect.fnUntraced(function* ({
    key,
    known,
    projectId,
  }: {
    readonly key: EntityKey;
    readonly known?: string;
    readonly projectId: ProjectId;
  }) {
    const { items, version } = yield* read(projectId);
    const item = Arr.findFirst(items, (other) => other.key === key);

    if (Option.isNone(item)) {
      return none({ version });
    }

    const own = shownOf(item.value);
    const people = yield* peopleIn(item.value);
    const digest = yield* digestOf({ item: own, people });

    return digest === known
      ? SamePageSchema.make({ version })
      : found(own, { digest, people, version });
  });
});
