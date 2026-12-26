import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { EditableConditionSchema } from "./editable/condition.ts";
import type { EditableCondition } from "./editable/condition.ts";
import { editable } from "./editable/config.ts";
import type { EditableConfig } from "./editable/config.ts";
import { divideInHalves, typeShare } from "./editable/serve-edit.ts";
import type { EditableServe } from "./editable/serve.ts";
import { TargetSchema, withTarget, withoutTarget } from "./targets/targets.ts";

type EditableRule = EditableConfig["rules"][number];

const PlaceSchema = Schema.Option(Schema.String);

/** Everything that a person can change in the configuration of a flag. A `place` is the id of a rule, or nothing for everybody else. */
export const ConfigEdit = UiSchema.TaggedEnum({
  AddedCondition: { condition: EditableConditionSchema, rule: Schema.String },
  AddedRule: { condition: EditableConditionSchema, id: Schema.String },
  AddedTarget: TargetSchema.fields,
  AddedTargets: {
    keys: Schema.Array(Schema.String),
    kind: Schema.String,
    variant: Schema.String,
  },
  ChangedCondition: {
    condition: EditableConditionSchema,
    index: Schema.Natural,
    rule: Schema.String,
  },
  ChangedShare: {
    place: PlaceSchema,
    text: Schema.String,
    variant: Schema.String,
  },
  DividedShares: { place: PlaceSchema },
  MovedRule: { rule: Schema.String, to: Schema.Natural },
  PickedKind: { kind: Schema.String, place: PlaceSchema },
  PickedOffVariant: { variant: Schema.String },
  PickedVariant: { place: PlaceSchema, variant: Schema.String },
  RemovedCondition: { index: Schema.Natural, rule: Schema.String },
  RemovedRule: { rule: Schema.String },
  RemovedTarget: { key: Schema.String, kind: Schema.String },
  Replaced: { config: FlagConfigSchema },
  Switched: { isOn: Schema.Boolean },
});

/**
 * What an edit has to know about the flag: its variants, and which ones are the defaults for on and
 * off. The exceptions with the `firstVariant` always come before all others.
 */
export const EditedFlagSchema = Schema.Struct({
  defaultVariants: Schema.Struct({ off: Schema.String, on: Schema.String }),
  firstVariant: Schema.optionalKey(Schema.String),
  variants: Schema.Array(Schema.Struct({ id: Schema.String })),
});

const mapRule = (
  config: EditableConfig,
  rule: string,
  change: (rule: EditableRule) => EditableRule
) => ({
  ...config,
  rules: Arr.map(config.rules, (known) =>
    known.id === rule ? change(known) : known
  ),
});

const mapServe = (
  config: EditableConfig,
  place: typeof PlaceSchema.Type,
  change: (serve: EditableServe) => EditableServe
) =>
  Option.match(place, {
    onNone: () => ({ ...config, fallthrough: change(config.fallthrough) }),
    onSome: (rule) =>
      mapRule(config, rule, (known) => ({
        ...known,
        serve: change(known.serve),
      })),
  });

const move = (config: EditableConfig, rule: string, to: number) =>
  Option.match(
    Arr.findFirst(config.rules, ({ id }) => id === rule),
    {
      onNone: () => config,
      onSome: (moved) => ({
        ...config,
        rules: Fn.pipe(
          Arr.filter(config.rules, ({ id }) => id !== rule),
          Arr.insertAt(Math.min(to, config.rules.length - 1), moved),
          Option.getOrElse(() => config.rules)
        ),
      }),
    }
  );

/** The configuration after an edit. An edit of a rule or a target that is not there changes nothing. */
export const editConfig = (
  config: EditableConfig,
  edit: typeof ConfigEdit.Type,
  flag: typeof EditedFlagSchema.Type
) => {
  const variants = Arr.map(flag.variants, ({ id }) => id);

  const next: EditableConfig = ConfigEdit.match(edit, {
    AddedCondition: ({ condition, rule }) =>
      mapRule(config, rule, (known) => ({
        ...known,
        conditions: [...known.conditions, condition],
      })),
    AddedRule: ({ condition, id }) => ({
      ...config,
      rules: [
        ...config.rules,
        {
          id,
          conditions: [condition],
          serve: { type: "variant" as const, variant: flag.defaultVariants.on },
        },
      ],
    }),
    AddedTarget: (target) => ({
      ...config,
      targets: withTarget(config.targets, target),
    }),
    AddedTargets: ({ keys, kind, variant }) => ({
      ...config,
      targets: Arr.reduce(keys, config.targets, (targets, key) =>
        withTarget(targets, { key, kind, variant })
      ),
    }),
    ChangedCondition: ({ condition, index, rule }) =>
      mapRule(config, rule, (known) => ({
        ...known,
        conditions: Arr.map(known.conditions, (current, at) =>
          at === index ? condition : current
        ),
      })),
    ChangedShare: ({ place, text, variant }) =>
      mapServe(config, place, (serve) =>
        typeShare(serve, { text, variant, variants })
      ),
    DividedShares: ({ place }) =>
      mapServe(config, place, (serve) =>
        divideInHalves(serve, {
          variants,
          candidates: [
            flag.defaultVariants.off,
            flag.defaultVariants.on,
            ...variants,
          ],
        })
      ),
    MovedRule: ({ rule, to }) => move(config, rule, to),
    PickedKind: ({ kind, place }) =>
      mapServe(config, place, (serve) =>
        serve.type === "rollout" ? { ...serve, kind } : serve
      ),
    PickedOffVariant: ({ variant }) => ({ ...config, offVariant: variant }),
    PickedVariant: ({ place, variant }) =>
      mapServe(config, place, () => ({ type: "variant", variant })),
    RemovedCondition: ({ index, rule }) =>
      mapRule(config, rule, (known) => ({
        ...known,
        conditions: Arr.filter(known.conditions, (_, at) => at !== index),
      })),
    RemovedRule: ({ rule }) => ({
      ...config,
      rules: Arr.filter(config.rules, ({ id }) => id !== rule),
    }),
    RemovedTarget: (target) => ({
      ...config,
      targets: withoutTarget(config.targets, target),
    }),
    Replaced: (other) => editable(other.config),
    Switched: ({ isOn }) => ({ ...config, on: isOn }),
  });

  return next;
};

const partThatChanged = (
  config: EditableConfig,
  {
    condition,
    index,
    rule,
  }: {
    readonly condition: EditableCondition;
    readonly index: number;
    readonly rule: string;
  }
) =>
  Arr.findFirst(config.rules, ({ id }) => id === rule).pipe(
    Option.flatMap(({ conditions }) => Arr.get(conditions, index)),
    Option.flatMap((known) =>
      known.type === "attribute" && condition.type === "attribute"
        ? Arr.findFirst(
            ["operator", "negate", "kind", "attribute", "text"] as const,
            (part) => known[part] !== condition[part]
          )
        : Option.none()
    ),
    Option.filter((part) => part !== "operator" && part !== "negate")
  );

const named = (place: typeof PlaceSchema.Type, ...parts: readonly string[]) =>
  Arr.join([...parts, ...Option.toArray(place)], " ");

/** Where a person types, so that all letters in one field are one step for "undo". Every other edit of `config` is a step of its own. */
export const fieldOf = (config: EditableConfig, edit: typeof ConfigEdit.Type) =>
  ConfigEdit.matchOrElse(
    edit,
    {
      ChangedCondition: (changed) =>
        Option.map(partThatChanged(config, changed), (part) =>
          named(Option.some(changed.rule), part, `${changed.index}`)
        ),
      ChangedShare: ({ place, variant }) =>
        Option.some(named(place, "share", variant)),
      PickedKind: ({ place }) => Option.some(named(place, "divided by")),
    },
    () => Option.none<string>()
  );
