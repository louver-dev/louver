import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import type { TargetSchema } from "./targets.ts";

/** Every target on its own, instead of a list of keys for each variant. */
export const targetsOf = ({ targets }: Pick<FlagConfig, "targets">) =>
  Arr.flatMap(targets, ({ keys, kind, variant }) =>
    Arr.map(
      keys,
      (key) => ({ key, kind, variant }) satisfies typeof TargetSchema.Type
    )
  );

/** Puts targets that stand alone into lists. Neighbours of the same kind with the same variant share one. */
export const inLists = (targets: readonly (typeof TargetSchema.Type)[]) =>
  Arr.reduce(
    targets,
    Arr.empty<FlagConfig["targets"][number]>(),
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
