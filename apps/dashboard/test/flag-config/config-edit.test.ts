import { describe, expect, it } from "@effect/vitest";
import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import { evaluate } from "@louver/core/evaluate";
import type { ContextEntry } from "@louver/core/ruleset/context";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { changesBetween } from "../../src/flag-config/config-changes.ts";
import { ConfigEdit, editConfig } from "../../src/flag-config/config-edit.ts";
import {
  editable,
  finish,
  unfinishedIn,
} from "../../src/flag-config/editable/config.ts";
import { rebase } from "../../src/flag-config/rebase.ts";
import {
  AnyEditSchema,
  anyConfig,
  editAll,
  editedFlag,
} from "../setup/flag-config.ts";

const isValid = Schema.is(FlagConfigSchema);

const empty: FlagConfig = {
  fallthrough: { type: "variant", variant: "off" },
  offVariant: "off",
  on: true,
  rules: [],
  targets: [],
};

const PersonSchema = Schema.Struct({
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

const answerTo = (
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

  const flag = {
    ...config,
    clientSide: true,
    salt: "salt",
    variants: Arr.map(editedFlag.variants, ({ id }) => ({ id, value: id })),
  };

  const ruleset = { flags: { flag }, segments: {}, version: 1 };

  const evaluation = evaluate(ruleset, "flag", {
    ...entry("organization", organization),
    ...entry("user", user),
  });

  return evaluation.type === "served" ? evaluation.variant : evaluation.error;
};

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

const seats = (text: string) =>
  ConfigEdit.AddedRule({
    condition: {
      text,
      attribute: "seats",
      kind: "user",
      negate: false,
      operator: "greaterThan",
      type: "attribute",
    },
    id: text,
  });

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

    expect(finish(next, config).fallthrough).toStrictEqual(config.fallthrough);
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
