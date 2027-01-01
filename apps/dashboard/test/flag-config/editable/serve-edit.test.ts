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

  it("gives the rest to a variant that is new since the person typed 100 %", () => {
    const first = typeShare(
      { type: "variant", variant: "on" },
      { text: "100.", variant: "on", variants: ["on", "old"] }
    );

    const next = typeShare(first, {
      text: "99",
      variant: "on",
      variants: ["on", "new"],
    });

    expect(finishServe(next)).toStrictEqual(
      Option.some({
        kind: "user",
        split: [
          { variant: "on", weight: 99_000 },
          { variant: "new", weight: 1000 },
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
    {
      name: "the kind was empty for a moment",
      next: "20.1",
      saving: { kind: "", text: "20" },
      split: [
        { variant: "off", weight: 52_900 },
        { variant: "on", weight: 20_100 },
        { variant: "deleted", weight: 27_000 },
      ],
    },
    {
      name: "a variant without users is gone",
      next: "99",
      saving: { kind: "organization", text: "100" },
      split: [
        { variant: "off", weight: 1000 },
        { variant: "on", weight: 99_000 },
      ],
    },
  ])(
    "counts from the saved shares if $name",
    ({ next, saving: { kind, text }, split }) => {
      const sent = typeShare(
        {
          kind: "organization",
          split: [
            { variant: "off", weight: 40_000 },
            { variant: "on", weight: 40_000 },
            { variant: "deleted", weight: 20_000 },
          ],
          type: "rollout",
          typed: Option.none(),
        },
        { text, variant: "on", variants: ["off", "on", "deleted"] }
      );

      const after = Option.map(finishServe(sent), (saved) =>
        typeShare(typeAfterSave({ ...sent, kind }, saved), {
          text: next,
          variant: "on",
          variants: ["off", "on"],
        })
      );

      expect(Option.map(after, (serve) => serve.split)).toStrictEqual(
        Option.some(split)
      );
    }
  );

  it.each([
    { kind: "organization", text: "100", variant: "on" },
    { kind: "user", text: "100", variant: "on" },
    { kind: "user", text: "0", variant: "off" },
  ])(
    "still serves a variant alone after $text % for $variant if a colleague saved its 100 % by $kind",
    ({ kind, text, variant }) => {
      const typed = typeShare(
        {
          kind: "user",
          split: [
            { variant: "off", weight: 60_000 },
            { variant: "on", weight: 40_000 },
          ],
          type: "rollout",
          typed: Option.none(),
        },
        { text, variant, variants: ["off", "on"] }
      );

      const after = typeAfterSave(typed, {
        kind,
        split: [{ variant: "on", weight: 100_000 }],
        type: "rollout",
      });

      expect(finishServe(after)).toStrictEqual(
        Option.some({ type: "variant", variant: "on" })
      );
    }
  );

  it.each(["", "9"])(
    "keeps what a person types after 100 % of all users: %o",
    (text) => {
      const typed = typeShare(
        { type: "variant", variant: "off" },
        { text, variant: "on", variants: ["off", "on"] }
      );

      expect(
        typeAfterSave(typed, { type: "variant", variant: "on" })
      ).toStrictEqual(typed);
    }
  );

  it("closes the distribution when all users get the variant", () => {
    const typed = typeShare(
      { type: "variant", variant: "off" },
      { text: "100", variant: "on", variants: ["off", "on"] }
    );

    const saved = { type: "variant", variant: "on" } as const;

    expect(typeAfterSave(typed, saved)).toStrictEqual(saved);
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
