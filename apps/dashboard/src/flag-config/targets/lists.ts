import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Order from "effect/Order";

import { groupNeighbours } from "#dashboard/domain/neighbours.ts";

import { idOfTarget } from "./targets.ts";
import type { TargetSchema } from "./targets.ts";

/** One key with its variant, and the name that no other target of the configuration has. */
export type NamedTarget = typeof TargetSchema.Type & {
  readonly id: string;
};

const separate = Fn.memoize((targets: FlagConfig["targets"]) =>
  Arr.flatMap(targets, ({ keys, kind, variant }) =>
    Arr.map(keys, (key) => ({
      id: idOfTarget({ key, kind }),
      key,
      kind,
      variant,
    }))
  )
);

/** Every target on its own with its name, instead of a list of keys for each variant. */
export const targetsOf = ({ targets }: Pick<FlagConfig, "targets">) =>
  separate(targets);

/** The targets in their order, by their names. Of two with the same name, the first one counts. */
export const targetsById = (targets: readonly NamedTarget[]) =>
  Arr.reduce(targets, new Map<string, NamedTarget>(), (known, target) =>
    known.has(target.id) ? known : known.set(target.id, target)
  );

/**
 * The targets with the neighbours of one kind in the order that they have in `other`. Those that
 * `other` does not have come first, so that they stay in front of the next kind wherever `other` has
 * their neighbours. The order of neighbours decides nothing, so everybody still gets the same.
 */
export const alignedInKinds = (
  targets: readonly NamedTarget[],
  other: readonly NamedTarget[]
) => {
  const places = new Map(Arr.map(other, ({ id }, index) => [id, index]));

  return Arr.flatMap(
    groupNeighbours(targets, ({ kind }) => kind),
    ({ items }) =>
      Arr.sortWith(items, ({ id }) => places.get(id) ?? -1, Order.Number)
  );
};

/** Puts targets that stand alone into lists. Neighbours of one kind get one list for each variant. */
export const inLists = (targets: readonly NamedTarget[]) =>
  Arr.flatMap(
    groupNeighbours(targets, ({ kind }) => kind),
    ({ items, name: kind }) =>
      Arr.map(
        Arr.dedupe(Arr.map(items, ({ variant }) => variant)),
        (variant) => ({
          keys: Arr.map(
            Arr.filter(items, (target) => target.variant === variant),
            ({ key }) => key
          ),
          kind,
          variant,
        })
      )
  ) satisfies FlagConfig["targets"];
