import { describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { editDraft } from "#dashboard/flag-config/draft-edit.ts";
import { draftOf } from "#dashboard/flag-config/draft.ts";
import type { Draft } from "#dashboard/flag-config/draft.ts";
import { ruleMarks } from "#dashboard/flag-config/rule-marks.ts";
import { editedFlag } from "#test/setup/flag-config.ts";
import { untouched } from "#test/setup/louver/flag-configs.ts";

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
    const start: Draft = draftOf(current);

    const markOf = ruleMarks(
      Arr.reduce(edits, start, (known, edit) =>
        editDraft(known, edit, editedFlag)
      )
    );

    expect(
      Arr.map(["r1", "r2", "r3", "r4", "new", "open"], (id) =>
        Option.some(id).pipe(markOf, Option.getOrNull)
      )
    ).toStrictEqual(["changed", null, null, "moved", "new", "unfinished"]);
  });
});
