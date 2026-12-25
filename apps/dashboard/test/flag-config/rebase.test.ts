import { describe, expect, it } from "@effect/vitest";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Effect from "effect/Effect";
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
import { AnyEditSchema, anyConfig, editAll } from "../setup/flag-config.ts";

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
