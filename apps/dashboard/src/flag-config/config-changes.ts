import { ConditionSchema } from "@louver/contracts/ruleset/condition";
import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import { ServeSchema } from "@louver/contracts/ruleset/serve";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { isSameServe } from "./editable/serve.ts";
import { hasOnlyFallthrough } from "./rows.ts";
import { idOfTarget, targetsOf } from "./targets.ts";

const PlacedRuleSchema = Schema.Struct({
  place: Schema.Natural,
  rule: Schema.Struct({
    conditions: Schema.Array(ConditionSchema),
    id: Schema.String,
    serve: ServeSchema,
  }),
});

type PlacedRule = typeof PlacedRuleSchema.Type;

const change = <S extends Schema.Constraint>(schema: S) => ({
  after: schema,
  before: schema,
});

/**
 * One difference between two configurations of a flag. The places of rules start at 1. A person
 * without a target has no variant.
 */
export const ConfigChange = UiSchema.TaggedEnum({
  AddedRule: PlacedRuleSchema.fields,
  ChangedConditions: {
    ...ConditionSchema.pipe(Schema.Array, change),
    place: Schema.Natural,
  },
  /** With `isAlone`, there are no rules and no exceptions that someone else could get. */
  ChangedFallthrough: { ...change(ServeSchema), isAlone: Schema.Boolean },
  ChangedOffVariant: change(Schema.String),
  ChangedServe: { ...change(ServeSchema), place: Schema.Natural },
  ChangedTargets: {
    ...Schema.String.pipe(Schema.Option, change),
    keys: Schema.Array(Schema.String),
    kind: Schema.String,
  },
  MovedRule: { ...change(Schema.Natural), rule: PlacedRuleSchema.fields.rule },
  RemovedRule: PlacedRuleSchema.fields,
  /** Several rules moved. The rules that were there before stand at `places` now, by their old places. */
  ReorderedRules: {
    moved: Schema.Array(Schema.String),
    places: Schema.Array(Schema.Natural),
  },
  /** Another exception decides now about somebody who fits several. */
  ReorderedTargets: change(FlagConfigSchema.fields.targets),
  Switched: { isOn: Schema.Boolean },
});

const longest = (rises: readonly (readonly number[])[]) =>
  Arr.reduce(rises, Arr.empty<number>(), (best, rise) =>
    rise.length > best.length ? [...rise] : best
  );

const longestRise = (places: readonly number[]) =>
  longest(
    Arr.reduce(places, Arr.empty<readonly number[]>(), (rises, place) => [
      ...rises,
      [
        ...longest(
          Arr.filter(rises, (rise) => Arr.every(rise, (known) => known < place))
        ),
        place,
      ],
    ])
  );

const placed = (rules: FlagConfig["rules"]) =>
  Arr.map(
    rules,
    (rule, index) => ({ place: index + 1, rule }) satisfies PlacedRule
  );

const missingIn = (
  rules: readonly PlacedRule[],
  other: readonly PlacedRule[]
) =>
  Arr.filter(
    rules,
    ({ rule }) => !Arr.some(other, (known) => known.rule.id === rule.id)
  );

const ifDifferent = <A, B>(
  before: A,
  after: A,
  toChange: (values: { readonly after: A; readonly before: A }) => B
) => (Equal.equals(before, after) ? [] : [toChange({ after, before })]);

const ifServed = <B>(
  before: Serve,
  after: Serve,
  toChange: (values: { readonly after: Serve; readonly before: Serve }) => B
) => (isSameServe(before, after) ? [] : [toChange({ after, before })]);

const moves = (
  moved: readonly (PlacedRule & { readonly earlier: PlacedRule })[],
  places: readonly number[]
) => {
  const [first] = moved;

  if (first === undefined) {
    return [];
  }

  const { earlier, place, rule } = first;

  return moved.length === 1 && earlier.place !== place
    ? [ConfigChange.MovedRule({ after: place, before: earlier.place, rule })]
    : [
        ConfigChange.ReorderedRules({
          places,
          moved: Arr.map(moved, (known) => known.rule.id),
        }),
      ];
};

const changesOfRules = (
  before: readonly PlacedRule[],
  after: readonly PlacedRule[]
) => {
  const kept = Arr.flatMap(after, (now) =>
    Arr.findFirst(before, ({ rule }) => rule.id === now.rule.id).pipe(
      Option.map((earlier) => ({ ...now, earlier })),
      Option.toArray
    )
  );

  const places = Arr.map(kept, ({ earlier }) => earlier.place);
  const stayed = longestRise(places);

  const moved = Arr.filter(
    kept,
    ({ earlier }) => !Arr.contains(stayed, earlier.place)
  );

  return [
    ...Arr.map(missingIn(before, after), (rule) =>
      ConfigChange.RemovedRule(rule)
    ),
    ...Arr.map(missingIn(after, before), (rule) =>
      ConfigChange.AddedRule(rule)
    ),
    ...moves(moved, places),
    ...Arr.flatMap(kept, ({ earlier, place, rule }) => [
      ...ifDifferent(earlier.rule.conditions, rule.conditions, (conditions) =>
        ConfigChange.ChangedConditions({ ...conditions, place })
      ),
      ...ifServed(earlier.rule.serve, rule.serve, (serves) =>
        ConfigChange.ChangedServe({ ...serves, place })
      ),
    ]),
  ];
};

const variantFor = (
  targets: ReturnType<typeof targetsOf>,
  { key, kind }: { readonly key: string; readonly kind: string }
) =>
  Arr.findFirst(
    targets,
    (target) => target.key === key && target.kind === kind
  ).pipe(Option.map(({ variant }) => variant));

type Targets = ReturnType<typeof targetsOf>;

const hasOtherOrder = (before: Targets, after: Targets) => {
  const kept = Arr.intersection(before, after);

  const places = Arr.map(Arr.intersection(after, before), (target) =>
    idOfTarget(target)
  );

  const placeOf = (target: Targets[number]) =>
    places.indexOf(idOfTarget(target));

  return Arr.some(kept, (first, index) =>
    Arr.some(
      Arr.drop(kept, index + 1),
      (second) =>
        first.kind !== second.kind &&
        first.variant !== second.variant &&
        placeOf(second) < placeOf(first)
    )
  );
};

const changesOfTargets = (before: FlagConfig, after: FlagConfig) => {
  if (Equal.equals(before.targets, after.targets)) {
    return [];
  }

  const earlier = targetsOf(before);
  const now = targetsOf(after);

  const differences = Fn.pipe(
    [...earlier, ...now],
    Arr.map((target) => ({
      key: target.key,
      switched: {
        after: variantFor(now, target),
        before: variantFor(earlier, target),
        kind: target.kind,
      },
    })),
    Arr.dedupe,
    Arr.filter(({ switched }) => !Equal.equals(switched.after, switched.before))
  );

  const changed = Fn.pipe(
    Arr.map(differences, ({ switched }) => switched),
    Arr.dedupe,
    Arr.map((switched) =>
      ConfigChange.ChangedTargets({
        ...switched,
        keys: Fn.pipe(
          Arr.filter(differences, (other) =>
            Equal.equals(other.switched, switched)
          ),
          Arr.map(({ key }) => key)
        ),
      })
    )
  );

  return hasOtherOrder(earlier, now)
    ? [
        ...changed,
        ConfigChange.ReorderedTargets({
          after: after.targets,
          before: before.targets,
        }),
      ]
    : changed;
};

/** What is different in `after`, in the order of the page: the switch, targets, rules, everybody else, and the variant for an off flag. */
export const changesBetween = (before: FlagConfig, after: FlagConfig) => [
  ...ifDifferent(before.on, after.on, (values) =>
    ConfigChange.Switched({ isOn: values.after })
  ),
  ...changesOfTargets(before, after),
  ...changesOfRules(placed(before.rules), placed(after.rules)),
  ...ifServed(before.fallthrough, after.fallthrough, (serves) =>
    ConfigChange.ChangedFallthrough({
      ...serves,
      isAlone: hasOnlyFallthrough(after),
    })
  ),
  ...ifDifferent(before.offVariant, after.offVariant, (variants) =>
    ConfigChange.ChangedOffVariant(variants)
  ),
];

/** Whether two configurations are the same for everybody who asks for the flag. */
export const isSameConfig = (left: FlagConfig, right: FlagConfig) =>
  Arr.isReadonlyArrayEmpty(changesBetween(left, right));
