import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";

import { finishCondition } from "./editable/condition.ts";
import type { EditableCondition } from "./editable/condition.ts";
import { editable } from "./editable/config.ts";
import type { EditableConfig } from "./editable/config.ts";
import { finishServe, isSameServe } from "./editable/serve.ts";
import type { EditableServe } from "./editable/serve.ts";
import {
  alignedInKinds,
  inLists,
  targetsById,
  targetsOf,
} from "./targets/lists.ts";
import { idOfTarget } from "./targets/targets.ts";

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

const insertMissing = (order: readonly string[], other: readonly string[]) => {
  const known = new Set(order);
  const [first, others] = Arr.span(other, (id) => !known.has(id));

  const [, placed] = Arr.mapAccum(others, "", (before, id) => {
    const after = known.has(id) ? id : before;

    return [after, { after, id }];
  });

  const behind = Arr.match(placed, {
    onEmpty: () => new Map<string, readonly string[]>(),
    onNonEmpty: (all) =>
      new Map(
        Arr.map(
          Arr.groupWith(all, (left, right) => left.after === right.after),
          (group) => [group[0].after, Arr.map(group, ({ id }) => id)]
        )
      ),
  });

  return [...first, ...Arr.flatMap(order, (id) => behind.get(id) ?? [id])];
};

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
    readonly aligned: (
      items: readonly A[],
      other: readonly A[]
    ) => readonly A[];
    readonly onTop: (versions: Versions<A>) => A;
  }
) => {
  const { aligned, idOf, onTop } = options;
  const idsOf = (items: readonly A[]) => Arr.map(items, (item) => idOf(item));

  const byId = (items: readonly A[]) =>
    new Map(Arr.map(items, (item) => [idOf(item), item]));

  const base = byId(lists.base);
  const mine = byId(lists.mine);
  const theirs = byId(lists.theirs);

  const common = Arr.filter(lists.base, (item) => mine.has(idOf(item)));

  const kept = Arr.filter(aligned(lists.mine, common), (item) =>
    base.has(idOf(item))
  );

  const [first, second] = Equal.equals(idsOf(kept), idsOf(common))
    ? [lists.theirs, lists.mine]
    : [lists.mine, lists.theirs];

  const leading = aligned(first, second);
  const order = insertMissing(idsOf(leading), idsOf(aligned(second, leading)));

  return Arr.flatMap(order, (id) =>
    Option.toArray(
      itemOnTop(
        {
          base: Option.fromUndefinedOr(base.get(id)),
          mine: Option.fromUndefinedOr(mine.get(id)),
          theirs: Option.fromUndefinedOr(theirs.get(id)),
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

const targetsOnTop = (versions: Versions<EditableConfig>) => {
  const { base, mine, theirs } = versions;

  if (Equal.equals(mine.targets, base.targets)) {
    return theirs.targets;
  }

  if (Equal.equals(theirs.targets, base.targets)) {
    return mine.targets;
  }

  const merged = listOnTop(
    {
      base: targetsOf(base),
      mine: targetsOf(mine),
      theirs: targetsOf(theirs),
    },
    {
      aligned: alignedInKinds,
      idOf: idOfTarget,
      onTop: (target) => pick(target),
    }
  );

  const shown = targetsById([...targetsOf(mine), ...targetsOf(theirs)]);

  return inLists(alignedInKinds(merged, [...shown.values()]));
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
      { aligned: Fn.identity, idOf: ({ id }) => id, onTop: ruleOnTop }
    ),
    targets: targetsOnTop({ base, mine, theirs }),
  } satisfies EditableConfig;
};
