import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import { Button, IconButton } from "@louver/ui/button";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import { Outcome } from "#dashboard/flag-config/drafts/draft-entry.ts";
import { refusalText } from "#dashboard/flag-config/drafts/owner.ts";
import type { Owner } from "#dashboard/flag-config/drafts/owner.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** Says what happened to a draft, with a way back. It stays until the person closes it or changes something. */
export const OutcomeBar = <M>(
  html: Html.H<M>,
  options: {
    readonly environment: typeof EnvironmentSchema.Type;
    readonly flag: Pick<Owner, "words">;
    readonly i18n: Translator;
    readonly onClose: M;
    readonly onTakeBack: (outcome: typeof Outcome.Type) => M;
    readonly outcome: typeof Outcome.Type;
  }
) => {
  const { environment, flag, i18n, onClose, onTakeBack, outcome } = options;

  const { action, text } = Outcome.match(outcome, {
    Discarded: () => ({
      action: Option.some(editorTexts(i18n).text("draft.bringBack")),
      text: [editorTexts(i18n).text("draft.discarded")],
    }),
    Refused: ({ refusal }) => ({
      action: Option.none<string>(),
      text: [refusalText(i18n, flag, refusal)],
    }),
    Saved: () => ({
      action: Option.some(editorTexts(i18n).text("draft.undoSave")),
      text: editorTexts(i18n).rich(
        "draft.saved",
        { environment: (name) => html.bdi.children(name) },
        { environment: environment.name }
      ),
    }),
  });

  return html.div.class("flex flex-wrap items-center gap-x-3 gap-y-2").children(
    html.p
      .class("min-w-40 flex-1 font-semibold text-pretty wrap-anywhere")
      .children(text),
    Option.match(action, {
      onNone: () => false,
      onSome: (label) =>
        Button(html, { onPress: onTakeBack(outcome) }).children(label),
    }),
    IconButton(html, {
      icon: "close",
      label: editorTexts(i18n).text("draft.close"),
      onPress: onClose,
    })
  );
};
