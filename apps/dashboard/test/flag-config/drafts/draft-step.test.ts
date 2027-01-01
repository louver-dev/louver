import { describe, expect, it } from "@effect/vitest";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";

import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { emptyEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import {
  DraftStep,
  stepEntry,
} from "#dashboard/flag-config/drafts/draft-step.ts";
import { isSameServe } from "#dashboard/flag-config/editable/serve.ts";
import {
  dividedBy,
  servesOf,
  shareOf,
  sharesIn,
  typeAll,
  typeDuringSave,
} from "#test/flag-config/typed-shares.ts";
import { editedFlag, evaluateConfig } from "#test/setup/flag-config.ts";

const PartSchema = Schema.Int.check(
  Schema.isBetween({ maximum: 49_999, minimum: 1 })
);

const ShareSchema = Schema.Int.check(
  Schema.isBetween({ maximum: 10_000, minimum: 0 })
);

const VariantSchema = Schema.Literals(["off", "on", "blue"]);

const usersOf = (serve: FlagConfig["fallthrough"], variant: string) => {
  const { config } = dividedBy(0, 0);

  return new Set(
    Arr.filter(
      Arr.makeBy(1000, (index) => `user-${index}`),
      (key) => {
        const served = evaluateConfig(
          { ...config, fallthrough: serve, rules: [] },
          { user: { key } }
        );

        return served.type === "served" && served.variant === variant;
      }
    )
  );
};

const inAnyOrder = (serve: FlagConfig["fallthrough"]) =>
  serve.type === "variant"
    ? serve
    : {
        ...serve,
        split: Arr.sortWith(
          serve.split,
          ({ variant }) => variant,
          Order.String
        ),
      };

const areSameServes = Arr.makeEquivalence(isSameServe);

const areTheSame = (ends: ReturnType<typeof typeDuringSave>) =>
  Option.match(ends, {
    onNone: () => true,
    onSome: ({ afterSave, duringSave }) =>
      Arr.every(Rec.values(duringSave), (shares) =>
        areSameServes(shares, afterSave)
      ),
  });

describe("a share that a person types while the server saves", () => {
  it.effect.prop(
    "divides the others like one that they type after the save",
    {
      late: Schema.Array(ShareSchema).check(Schema.isMinLength(1)),
      off: PartSchema,
      on: PartSchema,
      sent: ShareSchema.check(Schema.isBetween({ maximum: 9999, minimum: 1 })),
      variant: VariantSchema,
    },
    ({ late, off, on, sent, variant }) =>
      Effect.sync(() => {
        const ends = typeDuringSave(dividedBy(off, on), {
          late: Arr.map(late, (share) => shareOf(variant, share)),
          sent: [shareOf(variant, sent)],
        });

        expect(areTheSame(ends)).toBe(true);
      })
  );

  it("takes the variant from none of its saved users when it goes up", () => {
    const ends = typeDuringSave(dividedBy(40_000, 40_000), {
      late: [shareOf("on", 2010)],
      sent: [shareOf("on", 2000)],
    });

    const lost = Option.map(ends, ({ duringSave, saved }) =>
      Arr.zipWith(saved, duringSave["with an answer"], (before, after) =>
        usersOf(before, "on").difference(usersOf(after, "on"))
      )
    );

    expect(lost).toStrictEqual(Option.some([new Set(), new Set()]));
  });

  it("keeps what the person typed for another variant before", () => {
    const ends = typeDuringSave(dividedBy(40_000, 40_000), {
      late: [shareOf("off", 1000), shareOf("blue", 3000)],
      sent: [shareOf("on", 2000)],
    });

    const serve = {
      kind: "user",
      split: [
        { variant: "off", weight: 15_000 },
        { variant: "on", weight: 55_000 },
        { variant: "blue", weight: 30_000 },
      ],
      type: "rollout",
    };

    expect(
      Option.map(ends, ({ duringSave }) => duringSave["with an answer"])
    ).toStrictEqual(Option.some([serve, serve]));
  });
});

describe("the text that a person types while the server saves", () => {
  it.effect.prop(
    "counts the next share from the saved one",
    {
      kind: Schema.Literals(["organization", "user"]),
      next: ShareSchema,
      off: PartSchema,
      on: PartSchema,
      sent: ShareSchema,
      variant: VariantSchema,
    },
    ({ kind, next, off, on, sent, variant }) =>
      Effect.sync(() => {
        const share = shareOf(variant, sent);

        const ends = typeDuringSave(dividedBy(off, on, kind), {
          late: [{ ...share, text: ` ${share.text}` }],
          sent: [share],
        });

        const sharesAfter = (
          ...[entry, current]: Parameters<typeof sharesIn>
        ) =>
          Arr.map(
            sharesIn(
              typeAll(entry, current, [shareOf(variant, next)]),
              current
            ),
            (serve) => inAnyOrder(serve)
          );

        const isSameAsNew = Option.map(ends, ({ answered, current }) =>
          areSameServes(
            sharesAfter(answered, current),
            sharesAfter(emptyEntry, current)
          )
        );

        expect(Option.getOrElse(isSameAsNew, () => true)).toBe(true);
      })
  );

  it.each([
    { share: 2, text: "2." },
    { share: 2, text: "2," },
    { share: 2, text: "2.0" },
    { share: 2, text: " 2" },
    { share: 0, text: "0." },
  ])("stays as it is, and is no change to save: $text", ({ share, text }) => {
    const ends = typeDuringSave(dividedBy(60_000, 40_000), {
      late: [{ text, variant: "on" }],
      sent: [shareOf("on", share * 100)],
    });

    expect(Option.map(ends, ({ texts }) => texts)).toStrictEqual(
      Option.some({
        "with an answer": [text, text],
        "without an answer": [text, text],
      })
    );

    expect(
      Option.map(ends, ({ duringSave }) => duringSave["with an answer"])
    ).toStrictEqual(Option.map(ends, ({ saved }) => saved));
  });

  it("is not there after the save if the person typed nothing since", () => {
    const ends = typeDuringSave(dividedBy(40_000, 40_000), {
      late: [],
      sent: [shareOf("on", 200)],
    });

    expect(Option.map(ends, ({ texts }) => texts)).toStrictEqual(
      Option.some({
        "with an answer": [],
        "without an answer": [],
      })
    );
  });
});

describe("a draft on top of what a colleague saved", () => {
  it("has the shares of the colleague if the person typed the old ones again", () => {
    const current = dividedBy(33_000, 40_000);
    const newer = { ...dividedBy(3000, 95_000), revision: 2 };

    const switchedOff = stepEntry(
      emptyEntry,
      DraftStep.Edited({
        edit: ConfigEdit.Switched({ isOn: false }),
        flag: editedFlag,
      }),
      current
    );

    const typed = typeAll(switchedOff, current, [
      shareOf("on", 5000),
      shareOf("on", 4000),
    ]);

    expect(
      sharesIn(stepEntry(typed, DraftStep.TookOver(), newer), newer)
    ).toStrictEqual(servesOf(newer.config));
  });
});
