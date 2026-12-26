import { KeySchema } from "@louver/contracts/key";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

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

const areSameKind = (
  lists: FlagConfig["targets"],
  [left, right]: readonly [number, number]
) => {
  const between = Arr.take(
    Arr.drop(lists, Math.min(left, right)),
    Math.abs(left - right) + 1
  );

  return Arr.every(between, ({ kind }) => kind === between[0]?.kind);
};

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
  const own = Arr.filter(targets, (list) => list.kind === kind);

  const listOf = new Map(
    Arr.flatMap(Arr.reverse(own), (list) =>
      Arr.map(list.keys, (key) => [key, list] as const)
    )
  );

  const placed = Arr.reduce(
    keys,
    {
      lists: targets,
      movedTo: new Map<string, FlagConfig["targets"][number]>(),
    },
    ({ lists, movedTo }, key) => {
      const from = movedTo.get(key) ?? listOf.get(key);
      const place = from === undefined ? lists.length : lists.indexOf(from);

      const same = Arr.findFirst(
        lists,
        (list, index) =>
          list.kind === kind &&
          list.variant === variant &&
          (from === undefined || areSameKind(lists, [place, index]))
      );

      const to = Option.getOrElse(same, () => ({ keys: [], kind, variant }));

      movedTo.delete(key);

      return {
        lists: Option.isSome(same)
          ? lists
          : [...Arr.take(lists, place + 1), to, ...Arr.drop(lists, place + 1)],
        movedTo: movedTo.set(key, to),
      };
    }
  );

  const moved = Arr.fromIterable(placed.movedTo);

  return withoutEmpty(
    Arr.map(placed.lists, (list) =>
      list.kind === kind
        ? {
            ...list,
            keys: [
              ...Arr.filter(list.keys, (key) => !placed.movedTo.has(key)),
              ...Arr.map(
                Arr.filter(moved, ([, to]) => to === list),
                ([key]) => key
              ),
            ],
          }
        : list
    )
  );
};
