import { AttributeConditionSchema } from "@louver/contracts/ruleset/condition";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arbitrary from "effect/Arbitrary";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";

import { ConfigEdit, editConfig } from "../../src/flag-config/config-edit.ts";
import { editable } from "../../src/flag-config/editable-config.ts";
import type { EditableConfig } from "../../src/flag-config/editable-config.ts";
import { withTarget } from "../../src/flag-config/targets.ts";

const variantIds = ["off", "on", "blue"] as const;

export const editedFlag = {
  defaultVariants: { off: "off", on: "on" },
  variants: Arr.map(variantIds, (id) => ({ id })),
};

const VariantSchema = Schema.Literals(variantIds);
const KindSchema = Schema.Literals(["organization", "user"]);
const RuleIdSchema = Schema.Literals(["r1", "r2", "r3", "r4"]);

const short = Schema.isMaxLength(4);

const TargetSchema = Schema.Struct({
  key: Schema.Literals(["ann", "bob", "cem"]),
  kind: KindSchema,
  variant: VariantSchema,
});

const ServeDraftSchema = Schema.Union([
  VariantSchema,
  Schema.Struct({
    first: Schema.Int.check(Schema.isBetween({ maximum: 50_000, minimum: 0 })),
    second: Schema.Int.check(Schema.isBetween({ maximum: 50_000, minimum: 0 })),
    kind: KindSchema,
  }),
]);

const toServe = (draft: typeof ServeDraftSchema.Type) => {
  if (Schema.is(VariantSchema)(draft)) {
    return { type: "variant", variant: draft } satisfies Serve;
  }

  const { first, kind, second } = draft;

  return {
    kind,
    split: [
      { variant: "off", weight: first },
      { variant: "on", weight: second },
      { variant: "blue", weight: 100_000 - first - second },
    ],
    type: "rollout",
  } satisfies Serve;
};

const ConditionSchema = Schema.Union([
  Schema.Struct({ ...AttributeConditionSchema.fields, kind: KindSchema }),
  Schema.Struct({
    negate: Schema.Boolean,
    segment: Schema.Literals(["beta", "staff"]),
    type: Schema.Literal("segment"),
  }),
]);

const ConfigDraftSchema = Schema.Struct({
  fallthrough: ServeDraftSchema,
  offVariant: VariantSchema,
  on: Schema.Boolean,
  rules: Schema.Array(
    Schema.Struct({
      conditions: Schema.Array(ConditionSchema).check(short),
      id: RuleIdSchema,
      serve: ServeDraftSchema,
    })
  ).check(short),
  targets: Schema.Array(TargetSchema).check(short),
});

/** Any valid configuration of `editedFlag`. */
export const anyConfig = Arbitrary.schema(ConfigDraftSchema).pipe(
  Arbitrary.map(
    ({ fallthrough, offVariant, on, rules, targets }) =>
      ({
        offVariant,
        on,
        fallthrough: toServe(fallthrough),
        rules: Arr.map(
          Arr.dedupeWith(rules, (left, right) => left.id === right.id),
          ({ conditions, id, serve }) => ({
            conditions,
            id,
            serve: toServe(serve),
          })
        ),
        targets: Arr.reduce(
          targets,
          Arr.empty<FlagConfig["targets"][number]>(),
          (known, target) => withTarget(known, target)
        ),
      }) satisfies FlagConfig
  )
);

export const editAll = (
  config: FlagConfig,
  edits: readonly (typeof ConfigEdit.Type)[]
) => {
  const start: EditableConfig = editable(config);

  return Arr.reduce(edits, start, (known, edit) =>
    editConfig(known, edit, editedFlag)
  );
};

const { cases } = ConfigEdit;
const rule = { rule: RuleIdSchema };
const index = Schema.Int.check(Schema.isBetween({ maximum: 4, minimum: 0 }));
const place = Schema.Option(RuleIdSchema);

/** Any edit of a configuration of `editedFlag`, also one of a rule that is not there. */
export const AnyEditSchema = Schema.Union([
  Schema.Struct({ ...cases.AddedCondition.fields, ...rule }),
  Schema.Struct({ ...cases.AddedTarget.fields, ...TargetSchema.fields }),
  Schema.Struct({ ...cases.ChangedCondition.fields, ...rule, index }),
  Schema.Struct({
    ...cases.ChangedShare.fields,
    place,
    variant: VariantSchema,
    weight: Schema.Int.check(
      Schema.isBetween({ maximum: 100_000, minimum: 0 })
    ),
  }),
  Schema.Struct({ ...cases.DividedShares.fields, place }),
  Schema.Struct({ ...cases.MovedRule.fields, ...rule, to: index }),
  Schema.Struct({ ...cases.PickedKind.fields, kind: KindSchema, place }),
  Schema.Struct({ ...cases.PickedOffVariant.fields, variant: VariantSchema }),
  Schema.Struct({
    ...cases.PickedVariant.fields,
    place,
    variant: VariantSchema,
  }),
  Schema.Struct({ ...cases.RemovedCondition.fields, ...rule, index }),
  Schema.Struct({ ...cases.RemovedRule.fields, ...rule }),
  Schema.Struct({
    ...cases.RemovedTarget.fields,
    key: TargetSchema.fields.key,
    kind: KindSchema,
  }),
  cases.Switched,
]);
