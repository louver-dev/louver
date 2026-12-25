import { KeySchema } from "@louver/contracts/key";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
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

/** Every target on its own, instead of a list of keys for each variant. */
export const targetsOf = ({ targets }: Pick<FlagConfig, "targets">) =>
  Arr.flatMap(targets, ({ keys, kind, variant }) =>
    Arr.map(
      keys,
      (key) => ({ key, kind, variant }) satisfies typeof TargetSchema.Type
    )
  );

/** Takes a target away, whatever its variant is. */
export const withoutTarget = (
  targets: FlagConfig["targets"],
  { key, kind }: Pick<typeof TargetSchema.Type, "key" | "kind">
) =>
  Fn.pipe(
    Arr.map(targets, (target) =>
      target.kind === kind
        ? { ...target, keys: Arr.filter(target.keys, (known) => known !== key) }
        : target
    ),
    Arr.filter(({ keys }) => Arr.isReadonlyArrayNonEmpty(keys))
  );

/** Adds a target. One that is there already gets the new variant. */
export const withTarget = (
  targets: FlagConfig["targets"],
  target: typeof TargetSchema.Type
) => {
  const { key, kind, variant } = target;
  const others = withoutTarget(targets, target);

  const same = Arr.findFirstIndex(
    others,
    (other) => other.kind === kind && other.variant === variant
  );

  return Option.match(same, {
    onNone: () => [...others, { keys: [key], kind, variant }],
    onSome: (place) =>
      Arr.map(others, (other, index) =>
        index === place ? { ...other, keys: [...other.keys, key] } : other
      ),
  });
};
