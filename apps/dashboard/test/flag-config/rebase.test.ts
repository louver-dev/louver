import { describe, expect, it } from "@effect/vitest";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Schema from "effect/Schema";

import { changesBetween } from "#dashboard/flag-config/config-changes.ts";
import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import {
  editable,
  finish,
  unfinishedIn,
} from "#dashboard/flag-config/editable/config.ts";
import { rebase } from "#dashboard/flag-config/rebase.ts";
import {
  targetsById,
  targetsOf,
} from "#dashboard/flag-config/targets/lists.ts";
import { idOfTarget } from "#dashboard/flag-config/targets/targets.ts";
import {
  AddedTargetsSchema,
  AnyEditSchema,
  RemovedTargetSchema,
  answerTo,
  anyConfig,
  editAll,
} from "#test/setup/flag-config.ts";
import type { PersonSchema } from "#test/setup/flag-config.ts";

const rule = (id: string, variant = "on") => ({
  id,
  conditions: [],
  serve: { type: "variant" as const, variant },
});

const withRules = (...rules: FlagConfig["rules"]) =>
  ({
    rules,
    fallthrough: { type: "variant", variant: "off" },
    offVariant: "off",
    on: true,
    targets: [],
  }) satisfies FlagConfig;

const base = withRules(rule("r1"), rule("r2"), rule("r3"));

describe(rebase, () => {
  it.effect.prop(
    "takes everything from the others if I changed nothing",
    { base: anyConfig, theirs: anyConfig },
    (versions) =>
      Effect.sync(() => {
        const mine = editable(versions.base);

        expect(rebase({ ...versions, mine })).toStrictEqual(
          editable(versions.theirs)
        );
      })
  );

  it.effect.prop(
    "keeps everything of mine if the others changed nothing",
    { config: anyConfig, edits: Schema.Array(AnyEditSchema) },
    ({ config, edits }) =>
      Effect.sync(() => {
        const mine = editAll(config, edits);

        const result = rebase({ mine, base: config, theirs: config });

        expect(unfinishedIn(result)).toStrictEqual(unfinishedIn(mine));

        expect(
          changesBetween(finish(mine, config), finish(result, config))
        ).toStrictEqual([]);
      })
  );

  it.each([
    {
      change: "another rule",
      mine: withRules(rule("r1", "blue"), rule("r2"), rule("r3")),
      result: withRules(rule("r1", "blue"), rule("r2"), rule("r3", "off")),
      theirs: withRules(rule("r1"), rule("r2"), rule("r3", "off")),
    },
    {
      change: "the same rule",
      mine: withRules(rule("r1", "blue"), rule("r2"), rule("r3")),
      result: withRules(rule("r1", "blue"), rule("r2"), rule("r3")),
      theirs: withRules(rule("r1", "off"), rule("r2"), rule("r3")),
    },
    {
      change: "a rule that the others removed",
      mine: withRules(rule("r1"), rule("r2", "blue"), rule("r3")),
      result: withRules(rule("r1"), rule("r2", "blue")),
      theirs: withRules(rule("r1")),
    },
    {
      change: "the order, while the others added a rule",
      mine: withRules(rule("r3"), rule("r1"), rule("r2")),
      result: withRules(rule("r3"), rule("r1"), rule("new"), rule("r2")),
      theirs: withRules(rule("r1"), rule("new"), rule("r2"), rule("r3")),
    },
    {
      change: "nothing but a new rule, while the others moved one",
      mine: withRules(rule("r1"), rule("new"), rule("r2"), rule("r3")),
      result: withRules(rule("r3"), rule("r1"), rule("new"), rule("r2")),
      theirs: withRules(rule("r3"), rule("r1"), rule("r2")),
    },
  ])("keeps mine when I changed $change", ({ mine, result, theirs }) => {
    expect(rebase({ base, theirs, mine: editable(mine) })).toStrictEqual(
      editable(result)
    );
  });

  it("takes theirs for a rule that is in the end what it was before", () => {
    const place = Option.some("r1");
    const country = { attribute: "country", kind: "user", negate: false };

    const isIn = (...values: readonly string[]) => ({
      ...country,
      test: { operator: "in" as const, values },
      type: "attribute" as const,
    });

    const before = withRules({ ...rule("r1"), conditions: [isIn("DE", "AT")] });

    const condition = {
      ...country,
      operator: "in" as const,
      text: "DE,AT",
      type: "attribute" as const,
    };

    const mine = editAll(before, [
      ConfigEdit.DividedShares({ place }),
      ConfigEdit.ChangedShare({ place, text: "100", variant: "on" }),
      ConfigEdit.ChangedCondition({ condition, index: 0, rule: "r1" }),
    ]);

    const theirs = withRules({
      ...rule("r1", "blue"),
      conditions: [isIn("CH")],
    });

    expect(rebase({ mine, theirs, base: before })).toStrictEqual(
      editable(theirs)
    );
  });
});

const withoutExceptions = withRules();

const ownTargets = (
  config: Pick<FlagConfig, "targets">,
  { organization, user }: typeof PersonSchema.Type
) =>
  Arr.filter(targetsOf(config), ({ key, kind }) =>
    Option.contains(kind === "user" ? user : organization, key)
  );

const listOf = (kind: string, variant: string, ...members: string[]) => ({
  kind,
  variant,
  keys: members,
});

const keys = ["ann", "bob", "cem"] as const;
const sixTargets = Arr.cartesian(["organization", "user"], keys);

const everybody = Arr.map(
  Arr.cartesian(keys, keys),
  ([organization, user]) =>
    ({
      hasAttributes: false,
      organization: Option.some(organization),
      user: Option.some(user),
    }) satisfies typeof PersonSchema.Type
);

const deciders = (
  config: Pick<FlagConfig, "targets">,
  people: readonly (typeof PersonSchema.Type)[] = everybody
) =>
  Arr.map(people, (person) =>
    Option.map(Arr.head(ownTargets(config, person)), idOfTarget)
  );

const AddedUsersSchema = AddedTargetsSchema.mapFields((fields) => ({
  ...fields,
  kind: Schema.Literal("user"),
}));

const RemovedUserSchema = RemovedTargetSchema.mapFields((fields) => ({
  ...fields,
  kind: Schema.Literal("user"),
}));

const TargetPlacesSchema = Schema.Array(
  Schema.Struct({
    place: Schema.Int.check(Schema.isBetween({ maximum: 9, minimum: 0 })),
    variant: AddedTargetsSchema.fields.variant,
  })
).check(Schema.isMinLength(6));

const withPlaces = (places: typeof TargetPlacesSchema.Type) => {
  const targets = Arr.zipWith(
    sixTargets,
    places,
    ([kind, key], { place, variant }) => ({ key, kind, place, variant })
  );

  const placed = Arr.filter(targets, ({ place }) => place > 0);

  return {
    ...withoutExceptions,
    targets: Arr.map(
      Arr.sortWith(placed, ({ place }) => place, Order.Number),
      ({ key, kind, variant }) => ({ keys: [key], kind, variant })
    ),
  } satisfies FlagConfig;
};

const rebaseEdits = (
  before: FlagConfig,
  mineEdits: Parameters<typeof editAll>[1],
  theirEdits: typeof mineEdits
) => {
  const mine = editAll(before, mineEdits);
  const theirs = finish(editAll(before, theirEdits), before);

  return { mine, merged: rebase({ mine, theirs, base: before }) };
};

describe("the exceptions of a rebase", () => {
  it.effect.prop(
    "leaves everybody to the others whose exceptions I did not touch",
    {
      added: Schema.Array(AddedTargetsSchema),
      earlier: TargetPlacesSchema,
      later: TargetPlacesSchema,
      removed: Schema.Array(RemovedTargetSchema),
    },
    ({ added, earlier, later, removed }) =>
      Effect.sync(() => {
        const before = withPlaces(earlier);
        const theirs = withPlaces(later);
        const mine = editAll(before, [...added, ...removed]);
        const merged = rebase({ mine, theirs, base: before });

        const untouched = Arr.filter(everybody, (person) =>
          Equal.equals(ownTargets(mine, person), ownTargets(before, person))
        );

        const answers = (config: FlagConfig) =>
          Arr.map(untouched, (person) => answerTo(config, person));

        expect(answers(finish(merged, theirs))).toStrictEqual(answers(theirs));
      }),
    { arbitrary: { runs: 500 } }
  );

  it.effect.prop(
    "leaves it to the same exception to decide when others only gave somebody another variant",
    {
      added: Schema.Array(AddedTargetsSchema),
      earlier: TargetPlacesSchema,
      others: Schema.Array(AddedTargetsSchema),
      removed: Schema.Array(RemovedTargetSchema),
    },
    ({ added, earlier, others, removed }) =>
      Effect.sync(() => {
        const before = withPlaces(earlier);
        const known = targetsById(targetsOf(before));

        const regiven = Arr.filter(others, ({ keys: named, kind }) =>
          Arr.every(named, (key) => known.has(idOfTarget({ key, kind })))
        );

        const { merged, mine } = rebaseEdits(
          before,
          [...removed, ...added],
          regiven
        );

        expect(deciders(merged)).toStrictEqual(deciders(mine));
      }),
    { arbitrary: { runs: 500 } }
  );

  it("keeps my new exception in front of one that it stood in front of", () => {
    const acme = listOf("organization", "off", "acme");

    const before = {
      ...withoutExceptions,
      targets: [listOf("user", "on", "ann", "bob"), acme],
    };

    const mine = editAll(before, [
      ConfigEdit.AddedTargets({ keys: ["cem"], kind: "user", variant: "on" }),
    ]);

    const theirs = {
      ...withoutExceptions,
      targets: [listOf("user", "on", "ann"), acme, listOf("user", "on", "bob")],
    };

    expect(rebase({ mine, theirs, base: before }).targets).toStrictEqual([
      listOf("user", "on", "ann", "cem"),
      acme,
      listOf("user", "on", "bob"),
    ]);
  });

  it.effect.prop(
    "leaves everybody to me whose exceptions the others did not touch",
    {
      added: Schema.Array(AddedUsersSchema),
      earlier: TargetPlacesSchema,
      others: Schema.Array(Schema.Union([AddedUsersSchema, RemovedUserSchema])),
      removed: Schema.Array(RemovedTargetSchema),
    },
    ({ added, earlier, others, removed }) =>
      Effect.sync(() => {
        const { merged, mine } = rebaseEdits(
          withPlaces(earlier),
          [...removed, ...added],
          others
        );

        const touched = new Set(
          Arr.flatMap(others, (edit) =>
            "key" in edit ? [edit.key] : edit.keys
          )
        );

        const untouched = Arr.filter(everybody, ({ user }) =>
          Option.exists(user, (key) => !touched.has(key))
        );

        expect(deciders(merged, untouched)).toStrictEqual(
          deciders(mine, untouched)
        );
      }),
    { arbitrary: { runs: 500 } }
  );
});
