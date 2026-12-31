import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import { describe, expect, it } from "vite-plus/test";

import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { keyOf } from "#dashboard/flag-config/drafts/all-drafts.ts";
import { emptyEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import {
  DraftStep,
  stepEntry,
} from "#dashboard/flag-config/drafts/draft-step.ts";
import { questionAbout } from "#dashboard/flags/queries/existing-places.ts";
import { place } from "#test/setup/draft-stories.ts";
import { editedFlag } from "#test/setup/flag-config.ts";
import { bakery, kiosk } from "#test/setup/kiosk.ts";
import { begin } from "#test/trace/draft-world.ts";

const entry = stepEntry(
  emptyEntry,
  DraftStep.Edited({
    edit: ConfigEdit.Switched({ isOn: true }),
    flag: editedFlag,
  }),
  begin.saved
);

const askAbout = (
  projectId: typeof kiosk.id,
  doubts: { readonly bakery: number; readonly kiosk: number }
) =>
  Option.fromUndefinedOr(
    questionAbout(
      {
        entries: {
          [keyOf(place)]: { ...entry, doubts: doubts.kiosk },
          [keyOf({ ...place, projectId: bakery.id })]: {
            ...entry,
            doubts: doubts.bakery,
          },
        },
        isRestored: true,
      },
      { projectId, version: "1" }
    )
  ).pipe(
    Option.map((question) => question.doubts),
    Option.getOrThrow
  );

describe(questionAbout, () => {
  it("counts the doubts about the drafts of its project only", () => {
    const doubts = { bakery: 2, kiosk: 1 };

    expect(
      Rec.map({ bakery, kiosk }, ({ id }) => askAbout(id, doubts))
    ).toStrictEqual(doubts);
  });
});
