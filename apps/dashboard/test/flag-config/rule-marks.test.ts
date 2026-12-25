import { describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { ConfigEdit } from "../../src/flag-config/config-edit.ts";
import { DraftStep, stepDraft } from "../../src/flag-config/draft.ts";
import type { Draft } from "../../src/flag-config/draft.ts";
import { ruleMarks } from "../../src/flag-config/rule-marks.ts";
import { editedFlag } from "../setup/flag-config.ts";
import { untouched } from "../setup/flag-configs.ts";

const ruleFor = (id: string) => ({
  id,
  conditions: [{ negate: false, segment: id, type: "segment" as const }],
  serve: { type: "variant" as const, variant: "on" },
});

const current = {
  config: {
    ...untouched,
    rules: Arr.map(["r1", "r2", "r3", "r4"], (id) => ruleFor(id)),
  },
  revision: 1,
};

const edits = [
  ConfigEdit.PickedVariant({ place: Option.some("r1"), variant: "off" }),
  ConfigEdit.MovedRule({ rule: "r4", to: 1 }),
  ConfigEdit.AddedRule({
    condition: { negate: false, segment: "beta", type: "segment" },
    id: "new",
  }),
  ConfigEdit.AddedRule({
    condition: { negate: false, segment: "", type: "segment" },
    id: "open",
  }),
];

describe(ruleMarks, () => {
  it("marks what a draft did to each rule", () => {
    const draft = Arr.reduce(edits, Option.none<Draft>(), (known, edit) =>
      stepDraft(known, DraftStep.Edited({ current, edit, flag: editedFlag }))
    );

    const markOf = ruleMarks(Option.getOrThrow(draft));

    expect(
      Arr.map(["r1", "r2", "r3", "r4", "new", "open"], (id) =>
        Option.getOrNull(markOf(id))
      )
    ).toStrictEqual(["changed", null, null, "moved", "new", "unfinished"]);
  });
});
