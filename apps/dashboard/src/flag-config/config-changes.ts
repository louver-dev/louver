import { ConditionSchema } from "@louver/contracts/ruleset/condition";
import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import { ServeSchema } from "@louver/contracts/ruleset/serve";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { withoutNobody } from "#dashboard/flag-config/editable/config.ts";
import { isSameServe } from "#dashboard/flag-config/editable/serve.ts";
import {
  targetsById,
  targetsOf,
} from "#dashboard/flag-config/targets/lists.ts";

import { hasOnlyFallthrough } from "./rows.ts";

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
  /** With `firstKinds`, an exception for one of these kinds comes before this one, so it decides about somebody who fits both. */
  ChangedTargets: {
    ...Schema.String.pipe(Schema.Option, change),
    firstKinds: Schema.Array(Schema.String),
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

type Targets = ReturnType<typeof targetsById>;

const variantIn = (targets: Targets, id: string) =>
  Option.map(Option.fromUndefinedOr(targets.get(id)), ({ variant }) => variant);

interface KeptTarget {
  readonly kind: string;
  readonly place: number;
  readonly unchangedVariant: string | undefined;
}

const isAlike = (first: KeptTarget, second: KeptTarget) =>
  first.kind === second.kind &&
  first.unchangedVariant === second.unchangedVariant;

const canDecideOtherwise = (first: KeptTarget, second: KeptTarget) =>
  first.kind !== second.kind &&
  (first.unchangedVariant === undefined ||
    first.unchangedVariant !== second.unchangedVariant);

const hasOtherOrder = (before: Targets, after: Targets) => {
  const places = new Map(
    Arr.map(Arr.fromIterable(after.keys()), (id, place) => [id, place])
  );

  const kept = Arr.flatMap(
    Arr.fromIterable(before),
    ([id, { kind, variant }]) => {
      const place = places.get(id);
      const isSame = after.get(id)?.variant === variant;

      return place === undefined
        ? []
        : [
            {
              kind,
              place,
              unchangedVariant: isSame ? variant : undefined,
            } satisfies KeptTarget,
          ];
    }
  );

  return Arr.reduce(
    kept,
    { isFound: false, last: Arr.empty<KeptTarget>() },
    ({ isFound, last }, second) => ({
      isFound:
        isFound ||
        Arr.some(
          last,
          (first) =>
            second.place < first.place && canDecideOtherwise(first, second)
        ),
      last: Arr.some(
        last,
        (first) => isAlike(first, second) && first.place >= second.place
      )
        ? last
        : [...Arr.filter(last, (first) => !isAlike(first, second)), second],
    })
  ).isFound;
};

const kindsBefore = (targets: ReturnType<typeof targetsOf>, left: Targets) => {
  const [, named] = Arr.mapAccum(
    targets,
    Arr.empty<string>(),
    (kinds, { id, kind }) => [
      left.has(id) && !Arr.contains(kinds, kind) ? [...kinds, kind] : kinds,
      [id, kinds] as const,
    ]
  );

  return new Map(Arr.reverse(named));
};

const changesOfTargets = (before: FlagConfig, after: FlagConfig) => {
  if (Equal.equals(before.targets, after.targets)) {
    return [];
  }

  const earlier = targetsById(targetsOf(before));
  const now = targetsById(targetsOf(after));
  const kindsNow = kindsBefore(targetsOf(after), now);
  const kindsEarlier = kindsBefore(targetsOf(before), now);

  const differences = Arr.filter(
    Arr.fromIterable(new Map([...earlier, ...now]).values()),
    ({ id }) => earlier.get(id)?.variant !== now.get(id)?.variant
  );

  const firstKindsOf = ({ id, kind }: (typeof differences)[number]) =>
    Arr.filter(
      (now.has(id) ? kindsNow : kindsEarlier).get(id) ?? [],
      (known) => known !== kind
    );

  const alike = Arr.groupBy(differences, (target) =>
    Arr.join(
      [
        target.kind,
        earlier.get(target.id)?.variant ?? "",
        now.get(target.id)?.variant ?? "",
        ...firstKindsOf(target),
      ],
      " "
    )
  );

  const changed = Arr.map(Rec.values(alike), (group) => {
    const [target] = group;
    const { id, kind } = target;

    return ConfigChange.ChangedTargets({
      kind,
      after: variantIn(now, id),
      before: variantIn(earlier, id),
      firstKinds: firstKindsOf(target),
      keys: Arr.map(group, ({ key }) => key),
    });
  });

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

const changesInParts = (before: FlagConfig, after: FlagConfig) => [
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

/** What is different in `after`, in the order of the page: the switch, targets, rules, everybody else, and the variant for an off flag. Exceptions for nobody do not count. */
export const changesBetween = (before: FlagConfig, after: FlagConfig) =>
  changesInParts(withoutNobody(before), withoutNobody(after));

/** Whether two configurations are the same for everybody who asks for the flag. */
export const isSameConfig = (left: FlagConfig, right: FlagConfig) =>
  Arr.isReadonlyArrayEmpty(changesBetween(left, right));
