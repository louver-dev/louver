import { KeySchema } from "@louver/contracts/key";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { groupNeighbours } from "#dashboard/domain/neighbours.ts";

/** Somebody, or something, that always gets the same variant. */
export const TargetSchema = Schema.Struct({
  key: Schema.String,
  kind: Schema.String,
  variant: Schema.String,
});

/** Whether a text can name a kind of context, such as `user`. */
export const isKind = Schema.is(KeySchema);

/** The name of a target in a configuration, which has every key only once for each kind. */
export const idOfTarget = ({
  key,
  kind,
}: Pick<typeof TargetSchema.Type, "key" | "kind">) => `${kind} ${key}`;

const withoutEmpty = (targets: FlagConfig["targets"]) =>
  Arr.filter(targets, ({ keys }) => Arr.isReadonlyArrayNonEmpty(keys));

/** Takes a target away, whatever its variant is. */
export const withoutTarget = (
  targets: FlagConfig["targets"],
  { key, kind }: Pick<typeof TargetSchema.Type, "key" | "kind">
) =>
  withoutEmpty(
    Arr.map(targets, (list) =>
      list.kind === kind
        ? { ...list, keys: Arr.filter(list.keys, (known) => known !== key) }
        : list
    )
  );

/**
 * Adds a target for each key, one after the other. One that is there already gets the new variant
 * and keeps its place before or after the targets of other kinds, because the first one that fits
 * decides.
 */
export const withTargets = (
  targets: FlagConfig["targets"],
  {
    keys,
    kind,
    variant,
  }: { readonly keys: readonly string[] } & Omit<
    typeof TargetSchema.Type,
    "key"
  >
) => {
  const groups = groupNeighbours(
    [...targets, { keys: [], kind, variant }],
    (list) => list.kind
  );

  const known = new Map(
    Arr.reverse(
      Arr.flatMap(groups, ({ items, name }, index) =>
        name === kind
          ? Arr.flatMap(items, (list) =>
              Arr.map(list.keys, (key) => [key, index] as const)
            )
          : []
      )
    )
  );

  const start = Arr.findFirstIndex(
    groups,
    ({ items, name }) =>
      name === kind && Arr.some(items, (list) => list.variant === variant)
  );

  const { places } = Arr.reduce(
    keys,
    {
      first: Option.getOrElse(start, () => groups.length),
      places: new Map<string, number>(),
    },
    (added, key) => {
      const { first } = added;
      const place = added.places.get(key) ?? known.get(key) ?? first;

      added.places.delete(key);

      return {
        first: Math.min(first, place),
        places: added.places.set(key, place),
      };
    }
  );

  const addedTo = Arr.groupBy(
    Arr.fromIterable(places),
    ([, place]) => `${place}`
  );

  return withoutEmpty(
    Arr.flatMap(groups, ({ items }, index) => {
      const added = addedTo[`${index}`];

      if (added === undefined) {
        return items;
      }

      const lists = [...items, { keys: [], kind, variant }];

      const goal = Arr.findFirstIndex(
        lists,
        (list) => list.variant === variant
      );

      return Arr.map(lists, (list, at) => ({
        ...list,
        keys: [
          ...Arr.filter(list.keys, (key) => !places.has(key)),
          ...(Option.contains(goal, at) ? Arr.map(added, ([key]) => key) : []),
        ],
      }));
    })
  );
};
