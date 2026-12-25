import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";

import { finishCondition } from "./editable/condition.ts";
import type { EditableCondition } from "./editable/condition.ts";
import { editable } from "./editable/config.ts";
import type { EditableConfig } from "./editable/config.ts";
import { finishServe, isSameServe } from "./editable/serve.ts";
import type { EditableServe } from "./editable/serve.ts";
import { idOfTarget, targetsOf } from "./targets/targets.ts";

type Rule = EditableConfig["rules"][number];

interface Versions<A> {
  readonly base: A;
  readonly mine: A;
  readonly theirs: A;
}

const pick = <A>(
  { base, mine, theirs }: Versions<A>,
  isSame: (left: A, right: A) => boolean = Equal.equals
) => (isSame(mine, base) ? theirs : mine);

const isSameEdit = (left: EditableServe, right: EditableServe) =>
  Option.makeEquivalence(isSameServe)(finishServe(left), finishServe(right)) &&
  Option.isSome(finishServe(left));

const isSameCondition = (left: EditableCondition, right: EditableCondition) =>
  Equal.equals(left, right) ||
  Option.exists(finishCondition(left), (finished) =>
    Option.contains(finishCondition(right), finished)
  );

const areSameConditions = Arr.makeEquivalence(isSameCondition);

const insertMissing = (order: readonly string[], other: readonly string[]) =>
  Arr.reduce(other, order, (known, id, index) => {
    if (Arr.contains(known, id)) {
      return known;
    }

    const place = Arr.get(other, index - 1).pipe(
      Option.flatMap((before) =>
        Arr.findFirstIndex(known, (at) => at === before)
      ),
      Option.match({ onNone: () => 0, onSome: (at) => at + 1 })
    );

    return [...Arr.take(known, place), id, ...Arr.drop(known, place)];
  });

const orderOnTop = ({ base, mine, theirs }: Versions<readonly string[]>) =>
  Equal.equals(Arr.intersection(mine, base), Arr.intersection(base, mine))
    ? insertMissing(theirs, mine)
    : insertMissing(mine, theirs);

const itemOnTop = <A>(
  { base, mine, theirs }: Versions<Option.Option<A>>,
  onTop: (versions: Versions<A>) => A
) => {
  if (Option.isNone(base)) {
    return Option.orElse(mine, () => theirs);
  }

  if (Option.isNone(mine)) {
    return mine;
  }

  if (Option.isNone(theirs)) {
    return Option.filter(
      mine,
      (item) =>
        !Equal.equals(
          onTop({ base: base.value, mine: item, theirs: base.value }),
          base.value
        )
    );
  }

  return Option.some(
    onTop({ base: base.value, mine: mine.value, theirs: theirs.value })
  );
};

const listOnTop = <A>(
  lists: Versions<readonly A[]>,
  options: {
    readonly idOf: (item: A) => string;
    readonly onTop: (versions: Versions<A>) => A;
  }
) => {
  const { idOf, onTop } = options;
  const idsOf = (items: readonly A[]) => Arr.map(items, (item) => idOf(item));

  const find = (items: readonly A[], id: string) =>
    Arr.findFirst(items, (item) => idOf(item) === id);

  const order = orderOnTop({
    base: idsOf(lists.base),
    mine: idsOf(lists.mine),
    theirs: idsOf(lists.theirs),
  });

  return Arr.flatMap(order, (id) =>
    Option.toArray(
      itemOnTop(
        {
          base: find(lists.base, id),
          mine: find(lists.mine, id),
          theirs: find(lists.theirs, id),
        },
        onTop
      )
    )
  );
};

const ruleOnTop = ({ base, mine, theirs }: Versions<Rule>) => ({
  id: mine.id,
  conditions: pick(
    {
      base: base.conditions,
      mine: mine.conditions,
      theirs: theirs.conditions,
    },
    areSameConditions
  ),
  serve: pick(
    { base: base.serve, mine: mine.serve, theirs: theirs.serve },
    isSameEdit
  ),
});

const inLists = (targets: ReturnType<typeof targetsOf>) =>
  Arr.reduce(
    targets,
    Arr.empty<EditableConfig["targets"][number]>(),
    (lists, { key, kind, variant }) => {
      const last = Option.filter(
        Arr.last(lists),
        (list) => list.kind === kind && list.variant === variant
      );

      return Option.match(last, {
        onNone: () => [...lists, { keys: [key], kind, variant }],
        onSome: (list) => [
          ...Arr.dropRight(lists, 1),
          { ...list, keys: [...list.keys, key] },
        ],
      });
    }
  );

const targetsOnTop = (versions: Versions<EditableConfig>) => {
  const { base, mine, theirs } = versions;

  if (Equal.equals(mine.targets, base.targets)) {
    return theirs.targets;
  }

  return Equal.equals(theirs.targets, base.targets)
    ? mine.targets
    : inLists(
        listOnTop(
          {
            base: targetsOf(base),
            mine: targetsOf(mine),
            theirs: targetsOf(theirs),
          },
          { idOf: idOfTarget, onTop: (target) => pick(target) }
        )
      );
};

/**
 * Puts what one person changed on top of what somebody else saved in the meantime. Every part that
 * the person did not touch comes from `theirs`. Where both changed the same part, `mine` stays.
 */
export const rebase = (versions: {
  readonly base: FlagConfig;
  readonly mine: EditableConfig;
  readonly theirs: FlagConfig;
}) => {
  const base = editable(versions.base);
  const theirs = editable(versions.theirs);
  const { mine } = versions;

  return {
    fallthrough: pick(
      {
        base: base.fallthrough,
        mine: mine.fallthrough,
        theirs: theirs.fallthrough,
      },
      isSameEdit
    ),
    offVariant: pick({
      base: base.offVariant,
      mine: mine.offVariant,
      theirs: theirs.offVariant,
    }),
    on: pick({ base: base.on, mine: mine.on, theirs: theirs.on }),
    rules: listOnTop(
      { base: base.rules, mine: mine.rules, theirs: theirs.rules },
      { idOf: ({ id }) => id, onTop: ruleOnTop }
    ),
    targets: targetsOnTop({ base, mine, theirs }),
  } satisfies EditableConfig;
};
