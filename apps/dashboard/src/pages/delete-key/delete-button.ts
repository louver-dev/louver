import { Button } from "@louver/ui/button";
import type * as Html from "effect/ui/html/Html";

import { Question } from "#dashboard/components/question.ts";
import { writeTexts } from "#dashboard/domain/written-values.ts";
import { contextKeysTexts } from "#dashboard/texts/areas/context-keys/context-keys-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** The button that deletes a key everywhere, after a question that names the key and its places. */
export const DeleteButton = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly isAsking: boolean;
    readonly isSearching: boolean;
    readonly key: string;
    readonly onConfirm: M;
    readonly onToggle: (isOpen: boolean) => M;
    /** How many flags, segments and older versions lose the key, in words. */
    readonly places: string;
  }
) => {
  const { i18n, isAsking, isSearching, key } = options;
  const { onConfirm, onToggle, places } = options;
  const { text } = contextKeysTexts(i18n);

  return html.div.children(
    Button(html, {
      busy: isSearching,
      isDanger: true,
      onPress: onToggle(true),
      variant: "framed",
    }).children(text("delete")),
    Question(html, {
      i18n,
      onConfirm,
      onToggle,
      confirm: text("delete"),
      isOpen: isAsking,
      text: text("question.text", { places }),
      title: text("question.title", { key: writeTexts([key]) }),
    })
  );
};
