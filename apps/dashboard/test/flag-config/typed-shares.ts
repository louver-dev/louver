import type { CurrentConfigSchema } from "@louver/contracts/flag/config";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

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
import { editedFlag } from "#test/setup/flag-config.ts";

export const dividedBy = (off: number, on: number, kind = "user") => {
  const serve: FlagConfig["fallthrough"] = {
    kind,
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
  } satisfies typeof CurrentConfigSchema.Type;
};

export const shareOf = (variant: string, hundredths: number) => ({
  text: `${hundredths / 100}`,
  variant,
});

const edit = (
  entry: DraftEntry,
  current: typeof CurrentConfigSchema.Type,
  edits: readonly (typeof ConfigEdit.Type)[]
) =>
  Arr.reduce(edits, entry, (known, next) =>
    stepEntry(
      known,
      DraftStep.Edited({ edit: next, flag: editedFlag }),
      current
    )
  );

export const typeAll = (
  entry: DraftEntry,
  current: typeof CurrentConfigSchema.Type,
  shares: readonly ReturnType<typeof shareOf>[]
) =>
  edit(
    entry,
    current,
    Arr.flatMap(shares, (share) => [
      ConfigEdit.ChangedShare({ ...share, place: Option.none() }),
      ConfigEdit.ChangedShare({ ...share, place: Option.some("rule") }),
    ])
  );

export const servesOf = ({ fallthrough, rules }: FlagConfig) => [
  fallthrough,
  ...Arr.map(rules, ({ serve }) => serve),
];

export const sharesIn = (
  entry: DraftEntry,
  { config }: typeof CurrentConfigSchema.Type
) =>
  entry.draft.pipe(
    Option.match({
      onNone: () => config,
      onSome: (draft) => changesIn(draft).finished,
    }),
    servesOf
  );

const textsIn = ({ draft }: DraftEntry) =>
  Option.match(draft, {
    onNone: () => [],
    onSome: ({ config: { fallthrough, rules } }) =>
      Arr.flatMap(
        [fallthrough, ...Arr.map(rules, ({ serve }) => serve)],
        (serve) =>
          serve.type === "variant"
            ? []
            : serve.typed.pipe(
                Option.map(({ text }) => text),
                Option.toArray
              )
      ),
  });

export const typeDuringSave = (
  current: typeof CurrentConfigSchema.Type,
  {
    late,
    sent,
  }: Readonly<Record<"late" | "sent", readonly ReturnType<typeof shareOf>[]>>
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

      const seen = stepEntry(lost, DraftStep.Looked(), saved);

      return {
        answered,
        current: saved,
        texts: {
          "with an answer": textsIn(answered),
          "without an answer": textsIn(seen),
        },
        saved: servesOf(saved.config),
        afterSave: sharesIn(typeAll(emptyEntry, saved, late), saved),
        duringSave: {
          "with an answer": sharesIn(answered, saved),
          "without an answer": sharesIn(seen, saved),
          "without an answer, on top of a colleague": sharesIn(
            stepEntry(lost, DraftStep.TookOver(), newer),
            newer
          ),
        },
      };
    }
  );
