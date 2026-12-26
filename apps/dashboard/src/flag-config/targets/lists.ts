import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Order from "effect/Order";

import { idOfTarget } from "./targets.ts";
import type { TargetSchema } from "./targets.ts";

/** Every target on its own, instead of a list of keys for each variant. */
export const targetsOf = ({ targets }: Pick<FlagConfig, "targets">) =>
  Arr.flatMap(targets, ({ keys, kind, variant }) =>
    Arr.map(
      keys,
      (key) => ({ key, kind, variant }) satisfies typeof TargetSchema.Type
    )
  );

/** The targets in their order, by their names. Of two with the same name, the first one counts. */
export const targetsById = (targets: readonly (typeof TargetSchema.Type)[]) =>
  Arr.reduce(
    targets,
    new Map<string, typeof TargetSchema.Type>(),
    (known, target) => {
      const id = idOfTarget(target);

      return known.has(id) ? known : known.set(id, target);
    }
  );

const inKinds = (targets: readonly (typeof TargetSchema.Type)[]) =>
  Arr.match(targets, {
    onEmpty: () => [],
    onNonEmpty: (known) =>
      Arr.groupWith(known, (left, right) => left.kind === right.kind),
  });

/**
 * The targets with the neighbours of one kind in the order that they have in `other`. Those that
 * `other` does not have come first, so that they stay in front of the next kind wherever `other` has
 * their neighbours. The order of neighbours decides nothing, so everybody still gets the same.
 */
export const alignedInKinds = (
  targets: readonly (typeof TargetSchema.Type)[],
  other: readonly (typeof TargetSchema.Type)[]
) => {
  const places = new Map(
    Arr.map(other, (target, index) => [idOfTarget(target), index])
  );

  return Arr.flatMap(inKinds(targets), (group) =>
    Arr.sortWith(
      group,
      (target) => places.get(idOfTarget(target)) ?? -1,
      Order.Number
    )
  );
};

/** Puts targets that stand alone into lists. Neighbours of one kind get one list for each variant. */
export const inLists = (targets: readonly (typeof TargetSchema.Type)[]) =>
  Arr.flatMap(inKinds(targets), (group) =>
    Arr.map(
      Arr.dedupe(Arr.map(group, ({ variant }) => variant)),
      (variant) => ({
        keys: Arr.map(
          Arr.filter(group, (target) => target.variant === variant),
          ({ key }) => key
        ),
        kind: group[0].kind,
        variant,
      })
    )
  ) satisfies FlagConfig["targets"];
