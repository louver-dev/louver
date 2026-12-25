import { KeySchema } from "@louver/contracts/key";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { excludedFirst } from "./membership.ts";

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

/** Every target on its own, instead of a list of keys for each variant. */
export const targetsOf = ({ targets }: Pick<FlagConfig, "targets">) =>
  Arr.flatMap(targets, ({ keys, kind, variant }) =>
    Arr.map(
      keys,
      (key) => ({ key, kind, variant }) satisfies typeof TargetSchema.Type
    )
  );

const withoutKey = (
  targets: FlagConfig["targets"],
  { key, kind }: Pick<typeof TargetSchema.Type, "key" | "kind">
) =>
  Arr.map(targets, (list) =>
    list.kind === kind
      ? { ...list, keys: Arr.filter(list.keys, (known) => known !== key) }
      : list
  );

const withoutEmpty = (targets: FlagConfig["targets"]) =>
  Arr.filter(targets, ({ keys }) => Arr.isReadonlyArrayNonEmpty(keys));

/** Takes a target away, whatever its variant is. */
export const withoutTarget = (
  targets: FlagConfig["targets"],
  target: Pick<typeof TargetSchema.Type, "key" | "kind">
) => withoutEmpty(withoutKey(targets, target));

const areSameKind = (
  targets: FlagConfig["targets"],
  [left, right]: readonly [number, number]
) =>
  Arr.dedupe(
    Arr.map(
      targets.slice(Math.min(left, right), Math.max(left, right) + 1),
      ({ kind }) => kind
    )
  ).length === 1;

/**
 * Adds a target. One that is there already gets the new variant and keeps its place before or after
 * the targets of other kinds, because the first one that fits decides.
 */
export const withTarget = (
  targets: FlagConfig["targets"],
  target: typeof TargetSchema.Type
) => {
  const { key, kind, variant } = target;

  const place = Arr.findFirstIndex(
    targets,
    (list) => list.kind === kind && Arr.contains(list.keys, key)
  );

  const others = withoutKey(targets, target);

  const same = Arr.findFirstIndex(
    others,
    (list, index) =>
      list.kind === kind &&
      list.variant === variant &&
      !Option.exists(place, (from) => !areSameKind(targets, [from, index]))
  );

  const end = Option.match(place, {
    onNone: () => targets.length,
    onSome: (index) => index + 1,
  });

  return same.pipe(
    Option.match({
      onNone: () => [
        ...Arr.take(others, end),
        { keys: [key], kind, variant },
        ...Arr.drop(others, end),
      ],
      onSome: (at) =>
        Arr.map(others, (list, index) =>
          index === at ? { ...list, keys: [...list.keys, key] } : list
        ),
    }),
    withoutEmpty,
    excludedFirst
  );
};
