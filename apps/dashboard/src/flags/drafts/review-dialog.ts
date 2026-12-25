import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import { Button } from "@louver/ui/button";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "../../texts/i18n.ts";
import type { changeWords } from "../change-words.ts";
import { ChangeList } from "../history/change-list.ts";

/** Shows what a draft changes before it is saved. `problem` says why the server did not save it. */
export const ReviewDialog = <M>(
  html: Html.H<M>,
  options: {
    readonly changes: readonly ReturnType<typeof changeWords>[];
    readonly environment: typeof EnvironmentSchema.Type;
    readonly i18n: Translator;
    readonly isOpen: boolean;
    readonly isSaving: boolean;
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
        .children(ChangeList(html, { changes, i18n })),
      adminsOnly &&
        html.p
          .class("mt-4 text-pretty text-soft")
          .children(
            i18n.rich(
              "draft.review.admins",
              { environment: (text) => html.bdi.children(text) },
              { environment: name }
            )
          ),
      html.p
        .attr("role", "alert")
        .class("text-pretty text-danger not-empty:mt-4")
        .children(Option.getOrElse(problem, () => "")),
      DialogActions(html).children(
        Button(html, { element: close }).children(
          i18n.text("draft.review.back")
        ),
        Button(html, {
          busy: isSaving,
          onPress: options.onSave,
          variant: "primary",
        }).children(i18n.text("draft.review.save", { environment: name }))
      ),
    ],
    description: i18n.text("draft.review.lead"),
    key: "review",
    onToggle: options.onToggle,
    title: i18n.text("draft.review.title", { environment: name }),
  });
};
