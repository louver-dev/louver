import { describe, expect, it } from "@effect/vitest";
import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { changesBetween } from "#dashboard/flag-config/config-changes.ts";
import { ConfigEdit, editConfig } from "#dashboard/flag-config/config-edit.ts";
import {
  editable,
  finish,
  unfinishedIn,
} from "#dashboard/flag-config/editable/config.ts";
import { rebase } from "#dashboard/flag-config/rebase.ts";
import {
  AddedTargetsSchema,
  AnyEditSchema,
  PersonSchema,
  VariantSchema,
  answerTo,
  anyConfig,
  editAll,
  evaluationFor,
} from "#test/setup/flag-config.ts";

const isValid = Schema.is(FlagConfigSchema);

const empty: FlagConfig = {
  fallthrough: { type: "variant", variant: "off" },
  offVariant: "off",
  on: true,
  rules: [],
  targets: [],
};

const whoDecides = (config: FlagConfig, person: typeof PersonSchema.Type) => {
  const evaluation = evaluationFor(config, person);

  return evaluation.type === "served" ? evaluation.reason : evaluation.error;
};

const listOf = (kind: string, variant: string, ...keys: readonly string[]) => ({
  keys,
  kind,
  variant,
});

const rolledOutBy = (kind: string) =>
  ({
    ...empty,
    fallthrough: {
      kind,
      split: [
        { variant: "off", weight: 50_000 },
        { variant: "on", weight: 50_000 },
      ],
      type: "rollout",
    },
  }) satisfies FlagConfig;

const share = (variant: string, text: string) =>
  ConfigEdit.ChangedShare({ place: Option.none(), text, variant });

const moreThan = (text: string) =>
  ({
    text,
    attribute: "seats",
    kind: "user",
    negate: false,
    operator: "greaterThan",
    type: "attribute",
  }) as const;

const seats = (text: string) =>
  ConfigEdit.AddedRule({ condition: moreThan(text), id: text });

describe(editConfig, () => {
  it.effect.prop(
    "leads to a configuration that the server accepts, whatever the person does",
    { config: anyConfig, edits: Schema.Array(AnyEditSchema) },
    ({ config, edits }) =>
      Effect.sync(() => {
        const next = editAll(config, edits);

        expect(isValid(finish(next, config))).toBe(true);
      })
  );

  it.effect.prop(
    "is the same after opening and saving it",
    { config: anyConfig },
    ({ config }) =>
      Effect.sync(() => {
        const saved = finish(editable(config), empty);

        expect(changesBetween(config, saved)).toStrictEqual([]);
      })
  );

  it.effect.prop(
    "gives the same answer as before unless it lists a change",
    {
      config: anyConfig,
      edits: Schema.Array(AnyEditSchema),
      person: PersonSchema,
    },
    ({ config, edits, person }) =>
      Effect.sync(() => {
        const silent = Arr.filter(
          [
            finish(editAll(config, edits), config),
            { ...config, targets: Arr.reverse(config.targets) },
          ],
          (next) => Arr.isReadonlyArrayEmpty(changesBetween(config, next))
        );

        expect(Arr.map(silent, (next) => answerTo(next, person))).toStrictEqual(
          Arr.map(silent, () => answerTo(config, person))
        );
      })
  );

  it.effect.prop(
    "gives the answer of the other version after a merge without an own change",
    { base: anyConfig, person: PersonSchema, theirs: anyConfig },
    ({ base, person, theirs }) =>
      Effect.sync(() => {
        const merged = rebase({ base, theirs, mine: editable(base) });

        expect(answerTo(finish(merged, theirs), person)).toBe(
          answerTo(theirs, person)
        );
      })
  );

  it.effect.prop(
    "leaves it to the same exception to decide when that gets another variant",
    { config: anyConfig, person: PersonSchema, variant: VariantSchema },
    ({ config: any, person, variant }) =>
      Effect.sync(() => {
        const config = { ...any, on: true };

        const edits = Arr.flatMap(config.targets, ({ keys, kind }) =>
          Arr.map(keys, (key) =>
            ConfigEdit.AddedTargets({ keys: [key], kind, variant })
          )
        );

        expect(
          Arr.map(edits, (edit) =>
            whoDecides(finish(editAll(config, [edit]), config), person)
          )
        ).toStrictEqual(Arr.map(edits, () => whoDecides(config, person)));
      }),
    { arbitrary: { runs: 500 } }
  );

  it.effect.prop(
    "adds several exceptions like one after the other",
    { added: AddedTargetsSchema, config: anyConfig },
    ({ added, config }) =>
      Effect.sync(() => {
        const { keys, kind, variant } = added;

        expect(editAll(config, [added])).toStrictEqual(
          editAll(
            config,
            Arr.map(keys, (key) =>
              ConfigEdit.AddedTargets({ keys: [key], kind, variant })
            )
          )
        );
      }),
    { arbitrary: { runs: 500 } }
  );
});

describe("an edit", () => {
  it("leaves the exceptions where they are, whatever the name of their variant is", () => {
    const targets = [
      listOf("user", "on", "ann"),
      listOf("organization", "louver.segment.excluded", "acme"),
    ];

    const config = { ...empty, targets };

    const next = editAll(config, [
      ConfigEdit.AddedTargets({ keys: ["bob"], kind: "user", variant: "on" }),
    ]);

    const theirs = {
      ...empty,
      targets: [...targets, listOf("team", "on", "blue")],
    };

    expect(next.targets).toStrictEqual([
      listOf("user", "on", "ann", "bob"),
      listOf("organization", "louver.segment.excluded", "acme"),
    ]);

    expect(rebase({ theirs, base: config, mine: next }).targets).toStrictEqual([
      ...next.targets,
      listOf("team", "on", "blue"),
    ]);
  });

  it("still needs a key when everybody of another kind gets one variant", () => {
    const config = rolledOutBy("team");
    const next = finish(editAll(config, [share("on", "100")]), config);

    expect(next.fallthrough).toStrictEqual({
      kind: "team",
      split: [{ variant: "on", weight: 100_000 }],
      type: "rollout",
    });
  });

  it("serves one variant when every person gets it", () => {
    const config = rolledOutBy("user");
    const next = finish(editAll(config, [share("on", "100")]), config);

    expect(next.fallthrough).toStrictEqual({ type: "variant", variant: "on" });
  });

  it("does not take a wrong share for a change of the others", () => {
    const config = rolledOutBy("user");
    const next = editAll(config, [share("on", "30"), share("on", "300")]);

    expect(unfinishedIn(next)).toStrictEqual([
      { gap: "share", rule: Option.none() },
    ]);

    expect(next.fallthrough).toHaveProperty("split", [
      { variant: "off", weight: 70_000 },
      { variant: "on", weight: 30_000 },
      { variant: "blue", weight: 0 },
    ]);

    expect(finish(next, config).fallthrough).toStrictEqual(config.fallthrough);
  });

  it("does not count a variant with 0 %, and keeps it for shares that were there before", () => {
    const { fallthrough, ...others } = rolledOutBy("user");
    const split = [...fallthrough.split, { variant: "blue", weight: 0 }];
    const config = { ...others, fallthrough: { ...fallthrough, split } };

    const same = editAll(config, [share("on", "30"), share("on", "50")]);

    expect(finish(same, config)).toStrictEqual(config);

    expect(changesBetween(config, { ...others, fallthrough })).toStrictEqual(
      []
    );
  });

  it("changes and removes only the condition that the person picked", () => {
    const next = editAll(empty, [
      seats("1"),
      seats("2"),
      ConfigEdit.AddedCondition({ condition: moreThan("3"), rule: "1" }),
      ConfigEdit.AddedCondition({ condition: moreThan("4"), rule: "1" }),
      ConfigEdit.ChangedCondition({
        condition: moreThan("5"),
        index: 1,
        rule: "1",
      }),
      ConfigEdit.RemovedCondition({ index: 0, rule: "1" }),
    ]);

    expect(Arr.map(next.rules, ({ conditions }) => conditions)).toStrictEqual([
      [moreThan("5"), moreThan("4")],
      [moreThan("2")],
    ]);
  });

  it("asks for a number that nobody has to guess", () => {
    expect(
      Arr.map(
        unfinishedIn(editAll(empty, [seats("1,000"), seats("many")])),
        ({ gap }) => gap
      )
    ).toStrictEqual(["grouped", "notANumber"]);
  });

  it("divides from the shares before the person typed", () => {
    const config = {
      ...empty,
      fallthrough: {
        kind: "user",
        split: [
          { variant: "off", weight: 20_000 },
          { variant: "on", weight: 60_000 },
          { variant: "blue", weight: 20_000 },
        ],
        type: "rollout",
      },
    } satisfies FlagConfig;

    const next = editAll(config, [share("off", "100"), share("off", "10")]);

    expect(finish(next, config).fallthrough).toStrictEqual({
      kind: "user",
      split: [
        { variant: "off", weight: 10_000 },
        { variant: "on", weight: 68_000 },
        { variant: "blue", weight: 22_000 },
      ],
      type: "rollout",
    });
  });

  it("keeps everything with the only variant of a flag", () => {
    const next = editAll(
      empty,
      [ConfigEdit.DividedShares({ place: Option.none() })],
      { defaultVariants: { off: "off", on: "off" }, variants: [{ id: "off" }] }
    );

    expect(finish(next, empty)).toStrictEqual(empty);
  });
});

describe("thousands of exceptions", () => {
  it("can all get another variant at once, although their kinds alternate", () => {
    const people = Arr.makeBy(3000, (index) => `person-${index}`);

    const alternating = (variant: string) =>
      Arr.flatMap(people, (key) => [
        listOf("user", variant, key),
        listOf("organization", "on", key),
      ]);

    const next = editAll({ ...empty, targets: alternating("on") }, [
      ConfigEdit.AddedTargets({ keys: people, kind: "user", variant: "off" }),
    ]);

    expect(next.targets).toStrictEqual(alternating("off"));
  });
});
