import { describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { AnyTargetEditSchema, PersonSchema } from "../../setup/flag-config.ts";
import {
  AnySegmentSchema,
  answersFor,
  editedOnTop,
  load,
  namesIn,
  placesBefore,
  withPlans,
} from "../../setup/segment-config.ts";

const PlansSchema = Schema.Literals(["free", "pro", "team"]).pipe(
  Schema.Array,
  Schema.check(Schema.isMaxLength(2))
);

describe("a segment in the editor", () => {
  it.effect.prop(
    "has the same members as on the server, also after edits on top of what others saved",
    {
      base: AnySegmentSchema,
      edits: Schema.Array(AnyTargetEditSchema),
      person: PersonSchema,
      theirs: AnySegmentSchema,
    },
    ({ person, ...versions }) =>
      Effect.sync(() => {
        const { editor, server } = answersFor(editedOnTop(versions), person);

        expect(server).toStrictEqual(editor);
      })
  );
});

describe("a loaded segment", () => {
  it.effect.prop(
    "gives every rule a name of its own",
    { after: AnySegmentSchema, before: AnySegmentSchema },
    ({ after, before }) =>
      Effect.sync(() => {
        const names = namesIn(load(after, 2, load(before, 1)));

        expect(Arr.dedupe(names)).toStrictEqual(names);
        expect(names).toHaveLength(after.rules.length);
      })
  );

  it.each([
    {
      change: "put a rule in front",
      names: ["2.1", "1.1", "1.2", "1.3"],
      plans: ["new", "free", "team", "pro"],
    },
    {
      change: "removed the first rule",
      names: ["1.2", "1.3"],
      plans: ["team", "pro"],
    },
    {
      change: "changed the conditions of a rule",
      names: ["1.1", "1.2", "1.3"],
      plans: ["free", "new", "pro"],
    },
    {
      change: "moved a rule",
      names: ["1.3", "1.1", "1.2"],
      plans: ["pro", "free", "team"],
    },
  ])("knows the rules again after others $change", ({ names, plans }) => {
    const before = load(withPlans("free", "team", "pro"), 1);

    expect(namesIn(load(withPlans(...plans), 2, before))).toStrictEqual(names);
  });
});

describe("the history of a segment", () => {
  it.effect.prop(
    "knows the same rules again wherever it begins",
    {
      newer: Schema.Literals([1, 2]),
      versions: Schema.Tuple([
        PlansSchema,
        PlansSchema,
        PlansSchema,
        PlansSchema,
      ]),
    },
    ({ newer, versions }) =>
      Effect.sync(() => {
        const whole = placesBefore(versions);

        expect(placesBefore(versions, newer)).toStrictEqual(
          Arr.dropRight(whole, newer)
        );
      })
  );

  it("follows a rule that got other conditions, also if a newer one has the old ones", () => {
    const versions = [["free"], ["pro"], ["pro", "team"], ["free", "team"]];

    expect(placesBefore(versions, 2)).toStrictEqual([[0]]);
  });
});
