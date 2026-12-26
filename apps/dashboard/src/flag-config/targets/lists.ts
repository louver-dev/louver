import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";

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

/** Puts targets that stand alone into lists. Neighbours of the same kind with the same variant share one. */
export const inLists = (targets: readonly (typeof TargetSchema.Type)[]) =>
  Arr.match(targets, {
    onEmpty: () => [],
    onNonEmpty: (known) =>
      Arr.map(
        Arr.groupWith(
          known,
          (left, right) =>
            left.kind === right.kind && left.variant === right.variant
        ),
        (group) => ({
          keys: Arr.map(group, ({ key }) => key),
          kind: group[0].kind,
          variant: group[0].variant,
        })
      ),
  }) satisfies FlagConfig["targets"];
