import { describe, expect, it } from "@effect/vitest";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";

import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { changesIn } from "#dashboard/flag-config/draft.ts";
import { emptyEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import type { DraftEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import {
  DraftStep,
  SaveAnswer,
  answerSave,
  startSave,
  stepEntry,
} from "#dashboard/flag-config/drafts/draft-step.ts";
import { isSameServe } from "#dashboard/flag-config/editable/serve.ts";
import { editedFlag, evaluateConfig } from "#test/setup/flag-config.ts";

type Current = Parameters<typeof stepEntry>[2];

type Typed = Readonly<Record<"text" | "variant", string>>;

const PartSchema = Schema.Int.check(
  Schema.isBetween({ maximum: 50_000, minimum: 0 })
);

const ShareSchema = Schema.Int.check(
  Schema.isBetween({ maximum: 10_000, minimum: 0 })
);

const SavedShareSchema = Schema.Int.check(
  Schema.isBetween({ maximum: 9999, minimum: 1 })
);

const dividedBy = (off: number, on: number) => {
  const serve: FlagConfig["fallthrough"] = {
    kind: "user",
    split: [
      { variant: "off", weight: off },
      { variant: "on", weight: on },
      { variant: "blue", weight: 100_000 - off - on },
    ],
    type: "rollout",
  };

  return {
    config: {
      fallthrough: serve,
      offVariant: "off",
      on: true,
      rules: [{ conditions: [], id: "rule", serve }],
      targets: [],
    },
    revision: 1,
  } satisfies Current;
};

const shareOf = (variant: string, hundredths: number) => ({
  text: `${hundredths / 100}`,
  variant,
});

const edit = (
  entry: DraftEntry,
  current: Current,
  edits: readonly (typeof ConfigEdit.Type)[]
) =>
  Arr.reduce(edits, entry, (known, next) =>
    stepEntry(
      known,
      DraftStep.Edited({ edit: next, flag: editedFlag }),
      current
    )
  );

const typeAll = (
  entry: DraftEntry,
  current: Current,
  shares: readonly Typed[]
) =>
  edit(
    entry,
    current,
    Arr.flatMap(shares, (share) => [
      ConfigEdit.ChangedShare({ ...share, place: Option.none() }),
      ConfigEdit.ChangedShare({ ...share, place: Option.some("rule") }),
    ])
  );

const servesOf = ({ fallthrough, rules }: FlagConfig) => [
  fallthrough,
  ...Arr.map(rules, ({ serve }) => serve),
];

const sharesIn = (entry: DraftEntry, { config }: Current) =>
  entry.draft.pipe(
    Option.match({
      onNone: () => config,
      onSome: (draft) => changesIn(draft).finished,
    }),
    servesOf
  );

const typeDuringSave = (
  current: Current,
  { late, sent }: Readonly<Record<"late" | "sent", readonly Typed[]>>
) =>
  Option.map(
    startSave(typeAll(emptyEntry, current, sent)),
    ({ entry, request }) => {
      const saved = { config: request.config, revision: 2 };
      const newer = { config: { ...saved.config, on: false }, revision: 3 };
      const during = typeAll(entry, current, late);

      const answered = answerSave(
        during,
        request,
        SaveAnswer.Saved({ result: saved })
      );

      const lost = answerSave(
        during,
        request,
        SaveAnswer.Refused({ refusal: "unavailable" })
      );

      return {
        saved: servesOf(saved.config),
        afterSave: sharesIn(typeAll(emptyEntry, saved, late), saved),
        duringSave: {
          "with an answer": sharesIn(answered, saved),
          "without an answer": sharesIn(
            stepEntry(lost, DraftStep.Looked(), saved),
            saved
          ),
          "without an answer, on top of a colleague": sharesIn(
            stepEntry(lost, DraftStep.TookOver(), newer),
            newer
          ),
        },
      };
    }
  );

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
      sent: SavedShareSchema,
      variant: Schema.Literals(["off", "on", "blue"]),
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

describe("a draft on top of what a colleague saved", () => {
  it("has the shares of the colleague if the person typed the old ones again", () => {
    const current = dividedBy(33_000, 40_000);
    const newer = { ...dividedBy(3000, 95_000), revision: 2 };

    const typed = typeAll(
      edit(emptyEntry, current, [ConfigEdit.Switched({ isOn: false })]),
      current,
      [shareOf("on", 5000), shareOf("on", 4000)]
    );

    expect(
      sharesIn(stepEntry(typed, DraftStep.TookOver(), newer), newer)
    ).toStrictEqual(servesOf(newer.config));
  });
});
