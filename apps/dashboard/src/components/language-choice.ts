import { Button } from "@louver/ui/button";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { LanguageSchema, Texts, TextsMessage } from "#dashboard/texts/i18n.ts";

/** The name of each language in the language itself. */
export const languageNames = { de: "Deutsch", en: "English" };

const Message = UiSchema.TaggedEnum({
  PressedLanguage: { language: LanguageSchema },
});

/** The languages of the dashboard, each with a button that switches to it. */
export const LanguageChoice = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "LanguageChoice",
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: {
    PressedLanguage: (state, { language }) =>
      state.send(Texts, TextsMessage.ChangedLanguage({ language })),
  },
  view: (html) =>
    html.div
      .class("flex gap-1")
      .attrs({
        "aria-label": html.reads.i18n.text("language.label"),
        role: "group",
      })
      .children(
        Arr.map(LanguageSchema.literals, (language) =>
          Button(html, {
            onPress: Message.PressedLanguage({ language }),
            variant: "quiet",
          })
            .key(language)
            .class(
              "font-normal text-soft aria-pressed:font-semibold aria-pressed:text-ink"
            )
            .attrs({
              "aria-pressed": `${language === html.reads.i18n.language}`,
              lang: language,
            })
            .children(languageNames[language])
        )
      ),
});
