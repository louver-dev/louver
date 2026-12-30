import { assert, describe, expect, it } from "@effect/vitest";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { changesBetween } from "#dashboard/flag-config/config-changes.ts";
import { changeWords } from "#dashboard/flags/change-words.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";
import { anyConfig } from "#test/setup/flag-config.ts";
import { english, german } from "#test/setup/translators.ts";

const options = (i18n: Translator) => ({
  i18n,
  flag: {
    variants: [
      { id: "off", value: "white" },
      { id: "on", value: "green" },
      { id: "blue", value: "blue" },
    ] as const,
  },
  segmentName: (key: string) => key,
});

const half: Serve = {
  kind: "user",
  split: [
    { variant: "on", weight: 12_500 },
    { variant: "off", weight: 87_500 },
  ],
  type: "rollout",
};

const before: FlagConfig = {
  fallthrough: { type: "variant", variant: "off" },
  offVariant: "off",
  on: true,
  rules: [
    {
      conditions: [{ negate: false, segment: "beta", type: "segment" }],
      id: "r1",
      serve: { type: "variant", variant: "on" },
    },
  ],
  targets: [{ keys: ["ann", "bob"], kind: "user", variant: "on" }],
};

const wordsFor = (changed: Partial<FlagConfig>) =>
  Arr.map(changesBetween(before, { ...before, ...changed }), (change) =>
    changeWords(change, options(english))
  );

describe(changeWords, () => {
  it.effect.prop(
    "has a title in both languages for every change",
    { after: anyConfig, before: anyConfig },
    (configs) =>
      Effect.sync(() => {
        for (const change of changesBetween(configs.before, configs.after)) {
          const { title } = changeWords(change, options(english));
          const translated = changeWords(change, options(german)).title;

          assert.notStrictEqual(title, translated);

          assert.notMatch(`${title} ${translated}`, /\{\{|change\./u);
        }
      })
  );

  it("says how something was and how it is now", () => {
    expect(wordsFor({ fallthrough: half })).toStrictEqual([
      {
        after: Option.some("12.5% on, 87.5% off"),
        before: Option.some("off"),
        note: Option.none(),
        title: "Everyone else",
      },
    ]);
  });

  it("speaks of everyone when there is nobody else", () => {
    const alone = { ...before, rules: [], targets: [] };

    const words = Arr.map(
      changesBetween(alone, { ...alone, fallthrough: half }),
      (change) => changeWords(change, options(english))
    );

    expect(Arr.map(words, ({ title }) => title)).toStrictEqual(["Everyone"]);
  });

  it("says who a share is for when that changes", () => {
    const shared = { ...before, fallthrough: half };
    const after = { ...shared, fallthrough: { ...half, kind: "company" } };

    const words = Arr.map(changesBetween(shared, after), (change) =>
      changeWords(change, options(english))
    );

    expect(Arr.map(words, (change) => change.before)).toStrictEqual([
      Option.some("12.5% on, 87.5% off, divided by user"),
    ]);
  });

  it("gives the old places when several rules moved", () => {
    const rules = Arr.map(["a", "b", "c"], (id) => ({
      id,
      conditions: [],
      serve: { type: "variant" as const, variant: "on" },
    }));

    expect(
      Arr.map(
        changesBetween(
          { ...before, rules },
          { ...before, rules: Arr.reverse(rules) }
        ),
        (change) => changeWords(change, options(english))
      )
    ).toStrictEqual([
      {
        after: Option.some("3, 2, 1"),
        before: Option.some("1, 2, 3"),
        note: Option.none(),
        title: "New order of the rules, with their old numbers",
      },
    ]);
  });

  it("says when an exception of another kind decides first", () => {
    const acme = { keys: ["acme"], kind: "organization", variant: "on" };
    const ann = { keys: ["ann"], kind: "user", variant: "blue" };
    const shared = { ...before, targets: [acme] };

    const words = Arr.map(
      changesBetween(shared, { ...shared, targets: [acme, ann] }),
      (change) => changeWords(change, options(english))
    );

    expect(words).toStrictEqual([
      {
        after: Option.some("ann: blue"),
        before: Option.none(),
        note: Option.some(
          "If an exception for organization further up fits too, that one decides."
        ),
        title: "Added to the exceptions",
      },
    ]);
  });

  it("has only one side for what is new or gone", () => {
    expect(wordsFor({ rules: [], targets: [] })).toStrictEqual([
      {
        after: Option.none(),
        before: Option.some("ann and bob: on"),
        note: Option.none(),
        title: "Removed from the exceptions",
      },
      {
        after: Option.none(),
        before: Option.some("When Segment is beta: on"),
        note: Option.none(),
        title: "Rule 1 removed",
      },
    ]);
  });
});
