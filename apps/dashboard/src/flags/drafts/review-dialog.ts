import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import { Dialog } from "@louver/ui/dialog";
import { ErrorText } from "@louver/ui/error-text";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { DialogButtons } from "#dashboard/components/form/dialog-buttons.ts";
import type { changeWords } from "#dashboard/flags/change-words.ts";
import { ChangeList } from "#dashboard/flags/history/change-list.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** Shows what a draft changes before it is saved. `problem` says why the server did not save it. */
export const ReviewDialog = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: {
    readonly changes: readonly ReturnType<typeof changeWords>[];
    readonly environment: typeof EnvironmentSchema.Type;
    readonly i18n: Translator;
    readonly isOpen: boolean;
    readonly isSaving: boolean;
    /** What the changes mean for the people who get the flag. */
    readonly lead: string;
    /** Stands below the changes. */
    readonly more: C;
    readonly onSave: M;
    readonly onToggle: (isOpen: boolean) => M;
    readonly problem: Option.Option<string>;
  }
) => {
  const { changes, environment, i18n, isOpen, isSaving, problem } = options;
  const { adminsOnly, name } = environment;

  return Dialog(html, {
    isOpen,
    children: (close) => [
      html.div
        .class("mt-4 border-t border-line pt-4")
        .children(ChangeList(html, { changes, i18n }), options.more),
      adminsOnly &&
        html.p
          .class("mt-4 text-pretty text-soft")
          .children(
            editorTexts(i18n).rich(
              "draft.review.admins",
              { environment: (text) => html.bdi.children(text) },
              { environment: name }
            )
          ),
      ErrorText(html)
        .class("mt-3 text-pretty")
        .children(Option.getOrUndefined(problem)),
      DialogButtons(html, {
        close,
        i18n,
        cancel: editorTexts(i18n).text("draft.review.back"),
        confirm: editorTexts(i18n).text("draft.review.save", {
          environment: name,
        }),
        isBusy: isSaving,
        onPress: options.onSave,
      }),
    ],
    description: options.lead,
    key: "review",
    onToggle: options.onToggle,
    title: editorTexts(i18n).text("draft.review.title", { environment: name }),
  });
};
