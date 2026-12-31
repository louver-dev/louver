import type { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { UserNames } from "./audit.ts";

/** Finds the ids of the people in something, such as who changed a flag last. */
export type MentionsOf<Item> = (
  item: Item
) => readonly (string | null | undefined)[];

/** Finds the people in something with their names, each once and in the order of `idsIn`. Somebody who does not exist any more is missing. */
export const mentionedPeople = Effect.fnUntraced(function* <Item>(
  idsIn: MentionsOf<Item>
) {
  const namesOf = yield* UserNames;

  return Effect.fnUntraced(function* (item: Item) {
    const ids = Arr.dedupe(
      Arr.flatMap(idsIn(item), (id) => Arr.fromNullishOr(id))
    );

    if (Arr.isReadonlyArrayEmpty(ids)) {
      return [];
    }

    const names = yield* namesOf(ids);

    return Arr.flatMap(ids, (id) =>
      Option.fromUndefinedOr(names.get(id)).pipe(
        Option.map((name) => ({ id, name })),
        Option.toArray
      )
    ) satisfies typeof MentionedPeopleSchema.Type;
  });
});
