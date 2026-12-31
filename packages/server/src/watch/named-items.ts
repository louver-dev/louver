import type { ProjectId } from "@louver/contracts/id";
import type { KnownItems } from "@louver/contracts/list/known";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Fn from "effect/Function";
import * as HashSet from "effect/HashSet";
import * as Option from "effect/Option";

import { UserNames } from "#server/audit/audit.ts";

import type { ItemMemory } from "./remember-items.ts";

/** Reads the items of a list and the names of the people in them, such as who changed them last. It is the `latest` of a `listMemory`. `idsIn` finds the people in an item. */
export const namedItems = <Item, E>(
  { latest }: Pick<ItemMemory<Item, E>, "latest">,
  idsIn: (item: Item) => readonly (string | null | undefined)[]
) =>
  Effect.map(UserNames, (namesOf) => {
    const peopleOf = Fn.memoize((items: readonly Item[]) =>
      Fn.pipe(
        items,
        Arr.flatMap((item) => idsIn(item)),
        Arr.map((id) => Option.fromNullishOr(id)),
        Arr.getSomes,
        HashSet.fromIterable,
        Arr.fromIterable
      )
    );

    return Effect.fnUntraced(function* (
      projectId: ProjectId,
      last: KnownItems<Item> | undefined
    ) {
      const { overview, version } = yield* latest(projectId);
      const { items } = overview;
      const names = yield* namesOf(peopleOf(items));

      return last?.items === items && Equal.equals(last.names, names)
        ? { content: last, version }
        : { version, content: { items, names } };
    });
  });
