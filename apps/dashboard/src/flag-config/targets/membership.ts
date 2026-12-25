import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

/** The variants of a segment: who belongs to it, and who never does. Their names are too odd for the variant of a flag. */
export const membership = {
  excluded: "louver.segment.excluded",
  included: "louver.segment.included",
} as const;

/** Puts who never belongs to a segment first, because Louver asks for them first. The targets of a flag stay in their order. */
export const excludedFirst = (targets: FlagConfig["targets"]) => [
  ...Arr.filter(targets, ({ variant }) => variant === membership.excluded),
  ...Arr.filter(targets, ({ variant }) => variant !== membership.excluded),
];

/** Puts targets that stand alone into lists. Neighbours of the same kind with the same variant share one. */
export const inLists = (
  targets: readonly {
    readonly key: string;
    readonly kind: string;
    readonly variant: string;
  }[]
) =>
  excludedFirst(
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
    )
  );
