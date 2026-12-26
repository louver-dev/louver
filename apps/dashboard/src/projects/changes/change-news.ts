import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import type { Translator } from "../../texts/i18n.ts";
import { ChangeProblemSchema, whyUnchanged } from "./change-problem.ts";

/** What the last change did to something on a list. */
export const ChangeNews = UiSchema.TaggedEnum({
  Deleted: { name: Schema.String },
  NotCreated: { name: Schema.String, problem: ChangeProblemSchema },
  Unchanged: { name: Schema.String, problem: ChangeProblemSchema },
});

/** For `state.evolve(...)` when a dialog opens: the news about the last change go away. */
export const opening = <D extends string>(dialog: D) => ({
  dialog,
  news: Option.none(),
});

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
        NotCreated: ({ name, problem }) =>
          texts.text("notCreated", {
            name,
            problem: whyUnchanged(i18n, problem),
          }),
        Unchanged: ({ name, problem }) =>
          texts.text("unchanged", {
            name,
            problem: whyUnchanged(i18n, problem),
          }),
      })
    ),
    Option.getOrUndefined
  );
};

/**
 * For `onPropsChange` of a part of the settings: gives the `message` when the person may not change
 * it any more. Its buttons are gone then, so put the focus on its title.
 */
export const whenRightsGo =
  <M>(message: () => M) =>
  <P extends { readonly canManage: boolean }>(props: P, previous: P) =>
    previous.canManage && !props.canManage ? message() : undefined;
