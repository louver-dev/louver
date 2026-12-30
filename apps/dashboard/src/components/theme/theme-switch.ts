import { ThemeButton } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { Texts } from "#dashboard/texts/i18n.ts";

import { Theme, ThemeMessage } from "./theme.ts";

const Message = UiSchema.TaggedEnum({ PressedTheme: {} });

/** The button that switches between the light and the dark view. */
export const ThemeSwitch = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "ThemeSwitch",
  reads: { i18n: Texts, theme: Theme },
}).make({
  init: () => ({}),
  update: {
    PressedTheme: (state) =>
      state.send(Theme, ThemeMessage.PressedOtherTheme()),
  },
  view: (html) =>
    ThemeButton(html, {
      dark: html.reads.i18n.text("theme.dark"),
      light: html.reads.i18n.text("theme.light"),
      onPress: Message.PressedTheme(),
    }),
});
