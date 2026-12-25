import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";

import { editable } from "./editable-config.ts";
import type { EditableConfig } from "./editable-config.ts";
import { targetsOf, withTarget, withoutTarget } from "./targets.ts";

type Rules = EditableConfig["rules"];

interface Versions<A> {
  readonly base: A;
  readonly mine: A;
  readonly theirs: A;
}

const pick = <A>({ base, mine, theirs }: Versions<A>) =>
  Equal.equals(mine, base) ? theirs : mine;

const targetsOnTop = ({ base, mine, theirs }: Versions<EditableConfig>) => {
  const [before, after] = [targetsOf(base), targetsOf(mine)];

  const removed = Arr.filter(
    before,
    ({ key, kind }) =>
      !Arr.some(after, (target) => target.key === key && target.kind === kind)
  );

  return Arr.reduce(
    Arr.difference(after, before),
    Arr.reduce(removed, theirs.targets, (targets, target) =>
      withoutTarget(targets, target)
    ),
    (targets, target) => withTarget(targets, target)
  );
};

const idsOf = (rules: Rules) => Arr.map(rules, ({ id }) => id);

const ruleIn = (rules: Rules, id: string) =>
  Arr.findFirst(rules, (rule) => rule.id === id);

const ruleOnTop = (rules: Versions<Rules>, id: string) => {
  const mine = ruleIn(rules.mine, id);
  const theirs = ruleIn(rules.theirs, id);
  const base = ruleIn(rules.base, id);

  if (Option.isNone(base)) {
    return Option.orElse(mine, () => theirs);
  }

  if (Option.isNone(mine) || Equal.equals(mine, base)) {
    return Option.flatMap(mine, () => theirs);
  }

  return theirs.pipe(
    Option.map((rule) => ({
      id,
      conditions: pick({
        base: base.value.conditions,
        mine: mine.value.conditions,
        theirs: rule.conditions,
      }),
      serve: pick({
        base: base.value.serve,
        mine: mine.value.serve,
        theirs: rule.serve,
      }),
    })),
    Option.orElse(() => mine)
  );
};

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

const rulesOnTop = (rules: Versions<Rules>) => {
  const mine = idsOf(rules.mine);
  const theirs = idsOf(rules.theirs);
  const base = idsOf(rules.base);

  const isMoved = !Equal.equals(
    Arr.intersection(mine, base),
    Arr.intersection(base, mine)
  );

  return Arr.flatMap(
    isMoved ? insertMissing(mine, theirs) : insertMissing(theirs, mine),
    (id) => Option.toArray(ruleOnTop(rules, id))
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
    fallthrough: pick({
      base: base.fallthrough,
      mine: mine.fallthrough,
      theirs: theirs.fallthrough,
    }),
    offVariant: pick({
      base: base.offVariant,
      mine: mine.offVariant,
      theirs: theirs.offVariant,
    }),
    on: pick({ base: base.on, mine: mine.on, theirs: theirs.on }),
    rules: rulesOnTop({
      base: base.rules,
      mine: mine.rules,
      theirs: theirs.rules,
    }),
    targets: targetsOnTop({ base, mine, theirs }),
  } satisfies EditableConfig;
};
