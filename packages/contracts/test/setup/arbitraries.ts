import type { Flag } from "@louver/core/ruleset/flag";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arbitrary from "effect/Arbitrary";
import * as Arr from "effect/Array";
import * as Order from "effect/Order";
import * as Schema from "effect/Schema";

import { AttributeConditionSchema } from "#contracts/ruleset/condition.ts";
import { ScalarSchema } from "#contracts/ruleset/context.ts";
import { StoredJsonSchema } from "#contracts/ruleset/flag.ts";
import { StoredTextSchema } from "#contracts/text/text.ts";

const variantIds = ["a", "b", "c", "d"] as const;

const KindSchema = Schema.Literals(["organization", "user"]);
const ContextKeySchema = Schema.Literals(["k1", "k2", "k3"]);
const AttributeSchema = Schema.Literals(["age", "plan", "constructor"]);

const PickSchema = Schema.Int.check(
  Schema.isBetween({ maximum: variantIds.length - 1, minimum: 0 })
);

const short = Schema.isMaxLength(3);

const ServeDraftSchema = Schema.Union([
  Schema.Struct({ pick: PickSchema }),
  Schema.Struct({
    cuts: Schema.Array(
      Schema.Int.check(Schema.isBetween({ maximum: 100_000, minimum: 0 }))
    ).check(short),
    kind: KindSchema,
  }),
]);

const KeyListSchema = Schema.Struct({
  keys: Schema.Array(ContextKeySchema).check(short),
  kind: KindSchema,
});

const AttributeConditionDraftSchema = Schema.Struct({
  ...AttributeConditionSchema.fields,
  attribute: AttributeSchema,
  kind: KindSchema,
});

const ConditionDraftSchema = Schema.Union([
  AttributeConditionDraftSchema,
  Schema.Struct({
    negate: Schema.Boolean,
    segment: Schema.Literals(["beta", "staff"]),
    type: Schema.Literal("segment"),
  }),
]);

const SegmentDraftSchema = Schema.Struct({
  excluded: Schema.Array(KeyListSchema).check(short),
  included: Schema.Array(KeyListSchema).check(short),
  rules: Schema.Array(
    Schema.Struct({
      conditions: Schema.Array(AttributeConditionDraftSchema).check(short),
    })
  ).check(short),
});

const RulesetDraftSchema = Schema.Struct({
  clientSide: Schema.Boolean,
  fallthrough: ServeDraftSchema,
  off: PickSchema,
  on: Schema.Boolean,
  rules: Schema.Array(
    Schema.Struct({
      conditions: Schema.Array(ConditionDraftSchema).check(short),
      serve: ServeDraftSchema,
    })
  ).check(short),
  salt: StoredTextSchema,
  segments: Schema.Struct({
    beta: SegmentDraftSchema,
    staff: SegmentDraftSchema,
  }),
  targets: Schema.Array(
    Schema.Struct({ ...KeyListSchema.fields, pick: PickSchema })
  ).check(short),
  values: Schema.NonEmptyArray(StoredJsonSchema).check(
    Schema.isMaxLength(variantIds.length)
  ),
  version: Schema.Natural,
});

const withoutRepeats = (targets: typeof RulesetDraftSchema.Type.targets) => {
  const seen = new Set<string>();

  return Arr.map(targets, ({ keys, ...target }) => ({
    ...target,
    keys: Arr.filter(keys, (key) => {
      const id = `${target.kind}:${key}`;
      const isNew = !seen.has(id);

      seen.add(id);

      return isNew;
    }),
  }));
};

const toFlag = (draft: typeof RulesetDraftSchema.Type) => {
  const ids = variantIds.slice(0, draft.values.length);
  const idAt = (pick: number) => ids[pick % ids.length] ?? variantIds[0];

  const toServe = (serve: typeof ServeDraftSchema.Type) => {
    if ("pick" in serve) {
      return { type: "variant", variant: idAt(serve.pick) } satisfies Serve;
    }

    const ends = [
      ...Arr.sort(serve.cuts.slice(0, ids.length - 1), Order.Number),
      100_000,
    ];

    return {
      kind: serve.kind,
      split: Arr.map(ends, (end, index) => ({
        variant: idAt(index),
        weight: end - (ends[index - 1] ?? 0),
      })),
      type: "rollout",
    } satisfies Serve;
  };

  return {
    clientSide: draft.clientSide,
    fallthrough: toServe(draft.fallthrough),
    offVariant: idAt(draft.off),
    on: draft.on,
    rules: Arr.map(draft.rules, ({ conditions, serve }, index) => ({
      conditions,
      id: `rule ${index}`,
      serve: toServe(serve),
    })),
    salt: draft.salt,
    targets: Arr.map(withoutRepeats(draft.targets), ({ keys, kind, pick }) => ({
      keys,
      kind,
      variant: idAt(pick),
    })),
    variants: Arr.map(draft.values, (value, index) => ({
      id: idAt(index),
      value,
    })),
  } satisfies Flag;
};

export const validRuleset = Arbitrary.schema(RulesetDraftSchema).pipe(
  Arbitrary.map(
    (draft) =>
      ({
        flags: { checkout: toFlag(draft) },
        segments: draft.segments,
        version: draft.version,
      }) satisfies Ruleset
  )
);

const AttributeValueSchema = Schema.Union([
  ScalarSchema,
  Schema.Array(ScalarSchema),
]);

const ContextEntryDraftSchema = Schema.Struct({
  age: Schema.optionalKey(AttributeValueSchema),
  key: ContextKeySchema,
  plan: Schema.optionalKey(AttributeValueSchema),
});

export const ContextSchema = Schema.Struct({
  organization: Schema.optionalKey(ContextEntryDraftSchema),
  user: Schema.optionalKey(ContextEntryDraftSchema),
});
