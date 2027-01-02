import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { ChangeProblemSchema } from "./change-problem.ts";
import { whyUnchanged } from "./why-unchanged.ts";

/** What the last change did to something on a list. */
export const ChangeNews = UiSchema.TaggedEnum({
  Deleted: { name: Schema.String },
  Gone: { name: Schema.String },
  /** The server refused another name for the thing with this `id`. `isListed` says that the `name` is from a list that came after the refusal. */
  NameRefused: {
    id: Schema.String,
    isListed: Schema.Boolean,
    name: Schema.String,
    problem: ChangeProblemSchema,
  },
  NotCreated: { name: Schema.String, problem: ChangeProblemSchema },
  Saved: { name: Schema.String },
  Unchanged: { name: Schema.String, problem: ChangeProblemSchema },
});

/** For `state.evolve(...)` when a dialog opens: the news about the last change go away. */
export const opening = <D extends string>(dialog: D) => ({
  dialog,
  news: Option.none(),
});

/** For the `restore` of a list: after Back no dialog is open, and no old news shows. */
export const whenBack = <M extends object>(model: M) => ({
  ...model,
  dialog: "none" as const,
  news: Option.none(),
});

/**
 * Says on the page that a change did not work, and why. `about.name` is that of the thing or the
 * person, and `outcome` is the text for a change that surely did not happen.
 */
export const problemNews = (
  i18n: Translator,
  outcome: "members.notAdded" | "notCreated" | "unchanged",
  about: {
    readonly name: string;
    readonly problem: typeof ChangeProblemSchema.Type;
  }
) => {
  const { name, problem } = about;
  const texts = settingsTexts(i18n);

  return problem === "unavailable"
    ? texts.text("unanswered", { name })
    : texts.text(outcome, { name, problem: whyUnchanged(i18n, problem) });
};

/** The `news` of a `ListSection` after a change. */
export const changeNews = (
  i18n: Translator,
  news: Option.Option<typeof ChangeNews.Type>
) => {
  const texts = settingsTexts(i18n);

  return news.pipe(
    Option.map(
      ChangeNews.match({
        Deleted: (about) => texts.text("deleted", about),
        Gone: (about) => texts.text("gone", about),
        NameRefused: (about) => problemNews(i18n, "unchanged", about),
        NotCreated: (about) => problemNews(i18n, "notCreated", about),
        Saved: (about) => texts.text("saved", about),
        Unchanged: (about) => problemNews(i18n, "unchanged", about),
      })
    ),
    Option.getOrUndefined
  );
};
