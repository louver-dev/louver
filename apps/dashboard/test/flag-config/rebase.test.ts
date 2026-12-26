import { describe, expect, it } from "@effect/vitest";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { changesBetween } from "../../src/flag-config/config-changes.ts";
import { ConfigEdit } from "../../src/flag-config/config-edit.ts";
import {
  editable,
  finish,
  unfinishedIn,
} from "../../src/flag-config/editable/config.ts";
import { rebase } from "../../src/flag-config/rebase.ts";
import { targetsById, targetsOf } from "../../src/flag-config/targets/lists.ts";
import { idOfTarget } from "../../src/flag-config/targets/targets.ts";
import {
  AddedUsersSchema,
  RemovedUserSchema,
  TargetPlacesSchema,
  deciders,
  everybody,
  listOf,
  ownTargets,
  withPlaces,
  withoutExceptions,
} from "../setup/exceptions.ts";
import {
  AddedTargetsSchema,
  AnyEditSchema,
  RemovedTargetSchema,
  answerTo,
  anyConfig,
  editAll,
} from "../setup/flag-config.ts";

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

  it("takes theirs for a rule that serves in the end what it did before", () => {
    const place = Option.some("r1");

    const mine = editAll(base, [
      ConfigEdit.DividedShares({ place }),
      ConfigEdit.ChangedShare({ place, text: "100", variant: "on" }),
    ]);

    const theirs = withRules(rule("r1", "blue"), rule("r2"), rule("r3"));

    expect(rebase({ base, mine, theirs })).toStrictEqual(editable(theirs));
  });
});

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

  it("keeps my new exception behind everybody it stood behind", () => {
    const before = {
      ...withoutExceptions,
      targets: [listOf("user", "on", "ann", "bob")],
    };

    const mine = editAll(before, [
      ConfigEdit.AddedTargets({ keys: ["ann"], kind: "user", variant: "off" }),
      ConfigEdit.AddedTargets({
        keys: ["acme"],
        kind: "organization",
        variant: "off",
      }),
    ]);

    const theirs = {
      ...withoutExceptions,
      targets: [listOf("user", "on", "ann"), listOf("user", "blue", "bob")],
    };

    expect(rebase({ mine, theirs, base: before }).targets).toStrictEqual([
      listOf("user", "blue", "bob"),
      listOf("user", "off", "ann"),
      listOf("organization", "off", "acme"),
    ]);
  });

  it("keeps my new exception in front of one that I took out and added again", () => {
    const before = {
      ...withoutExceptions,
      targets: [listOf("organization", "on", "acme", "beta")],
    };

    const mine = editAll(before, [
      ConfigEdit.RemovedTarget({ key: "acme", kind: "organization" }),
      ConfigEdit.AddedTargets({ keys: ["ann"], kind: "user", variant: "on" }),
      ConfigEdit.AddedTargets({
        keys: ["acme"],
        kind: "organization",
        variant: "off",
      }),
    ]);

    const theirs = {
      ...withoutExceptions,
      targets: [
        listOf("organization", "on", "acme"),
        listOf("organization", "blue", "beta"),
      ],
    };

    expect(rebase({ mine, theirs, base: before }).targets).toStrictEqual([
      listOf("organization", "blue", "beta"),
      listOf("user", "on", "ann"),
      listOf("organization", "off", "acme"),
    ]);
  });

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
        const mine = editAll(before, [...removed, ...added]);

        const known = targetsById(targetsOf(before));

        const regiven = Arr.filter(others, ({ keys: named, kind }) =>
          Arr.every(named, (key) => known.has(idOfTarget({ key, kind })))
        );

        const theirs = finish(editAll(before, regiven), before);
        const merged = rebase({ mine, theirs, base: before });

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
        const before = withPlaces(earlier);
        const mine = editAll(before, [...removed, ...added]);
        const theirs = finish(editAll(before, others), before);
        const merged = rebase({ mine, theirs, base: before });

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

  it("takes the new order of the others when I only gave somebody another variant", () => {
    const users = { keys: ["ann", "bob", "cem"], kind: "user", variant: "on" };
    const acme = { keys: ["acme"], kind: "organization", variant: "off" };
    const before = { ...withoutExceptions, targets: [users, acme] };

    const mine = editAll(before, [
      ConfigEdit.AddedTargets({ keys: ["bob"], kind: "user", variant: "blue" }),
    ]);

    const theirs = { ...withoutExceptions, targets: [acme, users] };

    expect(rebase({ mine, theirs, base: before }).targets).toStrictEqual([
      acme,
      { ...users, keys: ["ann", "cem"] },
      { ...users, keys: ["bob"], variant: "blue" },
    ]);
  });
});
