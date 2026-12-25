import { assert, describe, expect, it } from "@effect/vitest";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";

import {
  ConfigChange,
  changesBetween,
} from "../../src/flag-config/config-changes.ts";
import { finish } from "../../src/flag-config/editable/config.ts";
import {
  AnyTargetEditSchema,
  PersonSchema,
  anyConfig,
  editAll,
  evaluationFor,
} from "../setup/flag-config.ts";

const rule = (id: string, variant = "on") => ({
  id,
  conditions: [],
  serve: { type: "variant" as const, variant },
});

const config = {
  fallthrough: { type: "variant" as const, variant: "off" },
  offVariant: "off",
  on: true,
  rules: Arr.map(["r1", "r2", "r3", "r4"], (id) => rule(id)),
  targets: [
    { keys: ["ann", "bob"], kind: "user", variant: "on" },
    { keys: ["cem"], kind: "user", variant: "off" },
  ],
};

const ann = (variant: string) => ({ keys: ["ann"], kind: "user", variant });

type Person = typeof PersonSchema.Type;

const decisionFor = (saved: FlagConfig, person: Person) => {
  const served = evaluationFor(saved, person);

  assert(served.type === "served");

  return {
    kinds: served.reason.type === "target" ? [served.reason.kind] : [],
    variant: served.variant,
  };
};

const reviewFor = (before: FlagConfig, after: FlagConfig, person: Person) => {
  const changes = changesBetween(before, after);

  return {
    earlier: decisionFor(before, person),
    isReordered: Arr.some(changes, (change) =>
      ConfigChange.guards.ReorderedTargets(change)
    ),
    now: decisionFor(after, person),
    theirs: Arr.filter(
      Arr.filter(changes, (change) =>
        ConfigChange.guards.ChangedTargets(change)
      ),
      ({ keys, kind }) =>
        Option.exists(
          kind === "user" ? person.user : person.organization,
          (key) => Arr.contains(keys, key)
        )
    ),
  };
};

type Review = ReturnType<typeof reviewFor>;

const isRight = (
  said: Option.Option<string>,
  { kinds, variant }: Review["now"],
  firstKinds: readonly string[]
) =>
  Option.getOrElse(said, () => variant) === variant ||
  Arr.some(kinds, (kind) => Arr.contains(firstKinds, kind));

const isOtherDecision = ({ earlier, now, theirs }: Review) =>
  [...earlier.kinds, ...now.kinds].length === 2 &&
  !Equal.equals(earlier.kinds, now.kinds) &&
  Arr.every(theirs, ({ after, before }) =>
    Option.isSome(Option.all([after, before]))
  );

const claims = {
  namesWhoGetsSomethingElse: ({ earlier, isReordered, now, theirs }) =>
    earlier.variant === now.variant ||
    isReordered ||
    Arr.isReadonlyArrayNonEmpty(theirs),
  saysThatAnotherOneDecides: (review) =>
    review.isReordered ||
    !isOtherDecision(review) ||
    (Arr.isReadonlyArrayEmpty(review.theirs) &&
      review.earlier.variant === review.now.variant),
  saysWhatTheyGet: ({ now, theirs }) =>
    Arr.every(theirs, ({ after, firstKinds }) =>
      isRight(after, now, firstKinds)
    ),
  saysWhatTheyGot: ({ earlier, isReordered, theirs }) =>
    isReordered ||
    theirs.length > 1 ||
    Arr.every(theirs, ({ before, firstKinds }) =>
      isRight(before, earlier, firstKinds)
    ),
} satisfies Record<string, (review: Review) => boolean>;

describe(changesBetween, () => {
  it.effect.prop(
    "is true for everybody who has an exception",
    {
      config: anyConfig,
      edits: Schema.Array(AnyTargetEditSchema),
      person: PersonSchema,
    },
    ({ config: any, edits, person }) =>
      Effect.sync(() => {
        const before = { ...any, on: true };
        const edited = finish(editAll(before, edits), before);
        const turned = { ...edited, targets: Arr.reverse(edited.targets) };
        const nexts = [edited, turned];

        const wrong = Arr.flatMap(nexts, (after) => {
          const review = reviewFor(before, after, person);

          return Rec.keys(Rec.filter(claims, (isKept) => !isKept(review)));
        });

        expect(wrong).toStrictEqual([]);
      }),
    { arbitrary: { runs: 500 } }
  );

  it("says that exceptions of other kinds come first, and only then", () => {
    const others = [
      { keys: ["acme"], kind: "organization", variant: "on" },
      { keys: ["bob"], kind: "user", variant: "on" },
    ];

    const withAnn = (variant: string) => ({
      ...config,
      targets: [...others, ann(variant)],
    });

    expect(changesBetween(withAnn("on"), withAnn("off"))).toStrictEqual([
      ConfigChange.ChangedTargets({
        after: Option.some("off"),
        before: Option.some("on"),
        firstKinds: ["organization"],
        keys: ["ann"],
        kind: "user",
      }),
    ]);

    const annFirst = {
      ...withAnn("on"),
      targets: Arr.reverse(withAnn("on").targets),
    };

    expect(
      changesBetween(annFirst, { ...config, targets: others })
    ).toStrictEqual([
      ConfigChange.ChangedTargets({
        after: Option.none(),
        before: Option.some("on"),
        firstKinds: [],
        keys: ["ann"],
        kind: "user",
      }),
    ]);
  });

  it.effect.prop(
    "finds nothing in the same configuration",
    { config: anyConfig },
    ({ config: any }) =>
      Effect.sync(() => {
        expect(changesBetween(any, any)).toStrictEqual([]);
      })
  );

  it("says that one rule moved, not that the others made room", () => {
    const rules = Arr.map(["r4", "r1", "r2", "r3"], (id) => rule(id));

    expect(changesBetween(config, { ...config, rules })).toStrictEqual([
      ConfigChange.MovedRule({ after: 1, before: 4, rule: rule("r4") }),
    ]);
  });

  it("says that the order is new when several rules moved", () => {
    const rules = Arr.map(["r3", "r2", "r1", "r4"], (id) => rule(id));

    expect(changesBetween(config, { ...config, rules })).toStrictEqual([
      ConfigChange.ReorderedRules({
        moved: ["r2", "r1"],
        places: [3, 2, 1, 4],
      }),
    ]);
  });

  it.each([
    { person: ["on", "on"], other: "off" },
    { person: ["on", "off"], other: "on" },
  ])(
    "finds a new order when the first exception had and has $person and the other one has $other",
    ({ other, person: [first = "", second = ""] }) => {
      const kiosk = { keys: ["kiosk"], kind: "organization", variant: other };

      const before = { ...config, targets: [ann(first), kiosk] };
      const after = { ...config, targets: [kiosk, ann(second)] };

      expect(changesBetween(before, after)).toContainEqual(
        ConfigChange.ReorderedTargets({
          after: after.targets,
          before: before.targets,
        })
      );
    }
  );

  it("does not call a rule moved when another one is gone or new", () => {
    const rules = Arr.map(["r5", "r2", "r3", "r4"], (id) => rule(id));

    expect(changesBetween(config, { ...config, rules })).toStrictEqual([
      ConfigChange.RemovedRule({ place: 1, rule: rule("r1") }),
      ConfigChange.AddedRule({ place: 1, rule: rule("r5") }),
    ]);
  });

  it("names a rule by its new place", () => {
    const rules = [rule("r2"), rule("r3", "blue"), rule("r4")];

    expect(changesBetween(config, { ...config, rules })).toStrictEqual([
      ConfigChange.RemovedRule({ place: 1, rule: rule("r1") }),
      ConfigChange.ChangedServe({
        after: { type: "variant", variant: "blue" },
        before: { type: "variant", variant: "on" },
        place: 2,
      }),
    ]);
  });

  it("leaves out exceptions for nobody", () => {
    const nobody = { keys: [], kind: "user", variant: "on" };
    const alone = { ...config, rules: [], targets: [nobody] };
    const kiosk = { keys: ["kiosk"], kind: "organization", variant: "off" };
    const targets = [ann("on"), kiosk];

    expect(changesBetween({ ...alone, targets: [] }, alone)).toStrictEqual([]);

    expect(
      changesBetween(alone, {
        ...alone,
        fallthrough: { type: "variant", variant: "on" },
      })
    ).toStrictEqual([
      ConfigChange.ChangedFallthrough({
        after: { type: "variant", variant: "on" },
        before: { type: "variant", variant: "off" },
        isAlone: true,
      }),
    ]);

    expect(
      changesBetween(
        { ...config, targets: [nobody, ...targets] },
        { ...config, targets: [...Arr.reverse(targets), nobody] }
      )
    ).toStrictEqual([
      ConfigChange.ReorderedTargets({
        after: Arr.reverse(targets),
        before: targets,
      }),
    ]);
  });

  it("puts targets with the same change together", () => {
    const targets = [
      { keys: ["dan", "cem", "eva"], kind: "user", variant: "on" },
    ];

    expect(changesBetween(config, { ...config, targets })).toStrictEqual([
      ConfigChange.ChangedTargets({
        after: Option.none(),
        before: Option.some("on"),
        firstKinds: [],
        keys: ["ann", "bob"],
        kind: "user",
      }),
      ConfigChange.ChangedTargets({
        after: Option.some("on"),
        before: Option.some("off"),
        firstKinds: [],
        keys: ["cem"],
        kind: "user",
      }),
      ConfigChange.ChangedTargets({
        after: Option.some("on"),
        before: Option.none(),
        firstKinds: [],
        keys: ["dan", "eva"],
        kind: "user",
      }),
    ]);
  });
});
