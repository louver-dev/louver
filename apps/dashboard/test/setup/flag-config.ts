import { AttributeConditionSchema } from "@louver/contracts/ruleset/condition";
import { evaluate } from "@louver/core/evaluate";
import type {
  ContextEntry,
  EvaluationContext,
} from "@louver/core/ruleset/context";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arbitrary from "effect/Arbitrary";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { ConfigEdit, editConfig } from "../../src/flag-config/config-edit.ts";
import type { EditedFlagSchema } from "../../src/flag-config/config-edit.ts";
import { editable } from "../../src/flag-config/editable/config.ts";
import type { EditableConfig } from "../../src/flag-config/editable/config.ts";

const variantIds = ["off", "on", "blue"] as const;

export const editedFlag = {
  defaultVariants: { off: "off", on: "on" },
  variants: Arr.map(variantIds, (id) => ({ id })),
};

export const VariantSchema = Schema.Literals(variantIds);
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
  targets: Schema.Array(
    Schema.Struct({
      keys: Schema.Array(TargetSchema.fields.key).check(short),
      kind: KindSchema,
      variant: VariantSchema,
    })
  ).check(short),
});

const withoutRepeats = (targets: (typeof ConfigDraftSchema.Type)["targets"]) =>
  Fn.pipe(
    Arr.map(targets, ({ keys, kind, variant }, index) => ({
      keys: Arr.filter(
        Arr.dedupe(keys),
        (key) =>
          !Arr.some(
            Arr.take(targets, index),
            (earlier) =>
              earlier.kind === kind && Arr.contains(earlier.keys, key)
          )
      ),
      kind,
      variant,
    })),
    Arr.filter(({ keys }) => Arr.isReadonlyArrayNonEmpty(keys))
  );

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
        targets: withoutRepeats(targets),
      }) satisfies FlagConfig
  )
);

export const editAll = (
  config: FlagConfig,
  edits: readonly (typeof ConfigEdit.Type)[],
  flag: typeof EditedFlagSchema.Type = editedFlag
) => {
  const start: EditableConfig = editable(config);

  return Arr.reduce(edits, start, (known, edit) =>
    editConfig(known, edit, flag)
  );
};

const { cases } = ConfigEdit;
const rule = { rule: RuleIdSchema };
const index = Schema.Int.check(Schema.isBetween({ maximum: 4, minimum: 0 }));
const place = Schema.Option(RuleIdSchema);

const ShareSchema = Schema.Literals(["0", "1", "12,5", "33.333", "50", "100"]);

/** An exception of `editedFlag` that is new or gets another variant. */
export const AddedTargetSchema = Schema.Struct({
  ...cases.AddedTarget.fields,
  ...TargetSchema.fields,
});

/** An exception of `editedFlag` that goes away, if it is there. */
export const RemovedTargetSchema = Schema.Struct({
  ...cases.RemovedTarget.fields,
  key: TargetSchema.fields.key,
  kind: KindSchema,
});

/** Any edit of the exceptions of `editedFlag`. */
export const AnyTargetEditSchema = Schema.Union([
  AddedTargetSchema,
  RemovedTargetSchema,
]);

/** Several exceptions for `editedFlag` at once, perhaps with a key that is there already. */
export const AddedTargetsSchema = Schema.Struct({
  ...cases.AddedTargets.fields,
  keys: Schema.Array(TargetSchema.fields.key).check(short),
  kind: KindSchema,
  variant: VariantSchema,
});

/** Any edit of a configuration of `editedFlag`, also one of a rule that is not there. */
export const AnyEditSchema = Schema.Union([
  Schema.Struct({ ...cases.AddedCondition.fields, ...rule }),
  AnyTargetEditSchema,
  AddedTargetsSchema,
  Schema.Struct({ ...cases.ChangedCondition.fields, ...rule, index }),
  Schema.Struct({
    ...cases.ChangedShare.fields,
    place,
    text: Schema.Union([ShareSchema, Schema.String]),
    variant: VariantSchema,
  }),
  Schema.Struct({ ...cases.DividedShares.fields, place }),
  Schema.Struct({ ...cases.MovedRule.fields, ...rule, to: index }),
  Schema.Struct({
    ...cases.PickedKind.fields,
    kind: Schema.Union([KindSchema, Schema.String]),
    place,
  }),
  Schema.Struct({ ...cases.PickedOffVariant.fields, variant: VariantSchema }),
  Schema.Struct({
    ...cases.PickedVariant.fields,
    place,
    variant: VariantSchema,
  }),
  Schema.Struct({ ...cases.RemovedCondition.fields, ...rule, index }),
  Schema.Struct({ ...cases.RemovedRule.fields, ...rule }),
  cases.Switched,
]);

/** Somebody who asks for a flag, for themselves, for an organization, or for both. */
export const PersonSchema = Schema.Struct({
  hasAttributes: Schema.Boolean,
  organization: Schema.Option(Schema.Literals(["ann", "bob", "cem"])),
  user: Schema.Option(Schema.Literals(["ann", "bob", "cem", "dan"])),
});

const attributesIn = ({ rules }: FlagConfig, kind: string) =>
  Arr.reduce(
    Arr.flatMap(rules, ({ conditions }) => conditions),
    {},
    (known: Omit<ContextEntry, "key">, condition) => {
      if (condition.type === "segment" || condition.kind !== kind) {
        return known;
      }

      const { attribute, test } = condition;

      if (test.operator === "exists") {
        return { ...known, [attribute]: true };
      }

      const [fitting = true] = "values" in test ? test.values : [test.value];

      return { ...known, [attribute]: fitting };
    }
  );

/** What an app sends for a person. With `hasAttributes` they have a value that fits for each attribute of the rules. */
export const contextFor = (
  config: FlagConfig,
  { hasAttributes, organization, user }: typeof PersonSchema.Type
) => {
  const entry = (kind: string, asking: Option.Option<string>) =>
    Option.match(asking, {
      onNone: () => ({}),
      onSome: (key) => ({
        [kind]: { ...(hasAttributes && attributesIn(config, kind)), key },
      }),
    });

  return {
    ...entry("organization", organization),
    ...entry("user", user),
  } satisfies EvaluationContext;
};

/** What `config` serves for a context, and why. */
export const evaluateConfig = (
  config: FlagConfig,
  context: EvaluationContext,
  segments: Ruleset["segments"] = {}
) => {
  const flag = {
    ...config,
    clientSide: true,
    salt: "salt",
    variants: Arr.map(editedFlag.variants, ({ id }) => ({ id, value: id })),
  };

  return evaluate({ segments, flags: { flag }, version: 1 }, "flag", context);
};

/** What `config` serves to a person, and why. */
export const evaluationFor = (
  config: FlagConfig,
  person: typeof PersonSchema.Type
) => evaluateConfig(config, contextFor(config, person));

/** The variant that `config` serves to a person. */
export const answerTo = (
  config: FlagConfig,
  person: typeof PersonSchema.Type
) => {
  const evaluation = evaluationFor(config, person);

  return evaluation.type === "served" ? evaluation.variant : evaluation.error;
};
