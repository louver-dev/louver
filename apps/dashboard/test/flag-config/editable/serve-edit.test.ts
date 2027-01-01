import { describe, expect, it } from "@effect/vitest";
import * as Option from "effect/Option";

import {
  typeAfterSave,
  typeShare,
} from "#dashboard/flag-config/editable/serve-edit.ts";
import { finishServe } from "#dashboard/flag-config/editable/serve.ts";

describe(typeShare, () => {
  it("gives nothing to a variant that somebody deleted while the person typed", () => {
    const first = typeShare(
      { type: "variant", variant: "off" },
      { text: "6", variant: "off", variants: ["off", "on", "old"] }
    );

    const next = typeShare(first, {
      text: "60",
      variant: "off",
      variants: ["off", "on"],
    });

    expect(finishServe(next)).toStrictEqual(
      Option.some({
        kind: "user",
        split: [
          { variant: "off", weight: 60_000 },
          { variant: "on", weight: 40_000 },
        ],
        type: "rollout",
      })
    );
  });

  it("leaves a share to a variant that the page does not know yet", () => {
    const next = typeShare(
      {
        kind: "user",
        split: [
          { variant: "off", weight: 40_000 },
          { variant: "on", weight: 40_000 },
          { variant: "new", weight: 20_000 },
        ],
        type: "rollout",
        typed: Option.none(),
      },
      { text: "10", variant: "off", variants: ["off", "on"] }
    );

    expect(finishServe(next)).toStrictEqual(
      Option.some({
        kind: "user",
        split: [
          { variant: "off", weight: 10_000 },
          { variant: "on", weight: 60_000 },
          { variant: "new", weight: 30_000 },
        ],
        type: "rollout",
      })
    );
  });
});

describe(typeAfterSave, () => {
  it("still divides from the shares before when the saved one is 100 %", () => {
    const variants = ["off", "on", "blue"];

    const sent = typeShare(
      {
        kind: "organization",
        split: [
          { variant: "off", weight: 60_000 },
          { variant: "on", weight: 40_000 },
          { variant: "blue", weight: 0 },
        ],
        type: "rollout",
        typed: Option.none(),
      },
      { text: "100", variant: "on", variants }
    );

    const late = typeShare(sent, { text: "90", variant: "on", variants });

    expect(
      Option.map(finishServe(sent), (saved) => typeAfterSave(late, saved))
    ).toStrictEqual(Option.some(late));
  });

  it.each([
    { name: "the typed one", text: "0", variant: "blue" },
    { name: "another one", text: "100", variant: "off" },
    { name: "an unused one", text: "50", variant: "on" },
  ])("does not save a variant with 0 % again: $name", ({ text, variant }) => {
    const sent = typeShare(
      {
        kind: "organization",
        split: [
          { variant: "off", weight: 40_000 },
          { variant: "on", weight: 40_000 },
          { variant: "blue", weight: 20_000 },
        ],
        type: "rollout",
        typed: Option.none(),
      },
      { text, variant, variants: ["off", "on", "blue", "new"] }
    );

    const saved = finishServe(sent);

    expect(
      Option.flatMap(saved, (serve) => finishServe(typeAfterSave(sent, serve)))
    ).toStrictEqual(saved);
  });
});
