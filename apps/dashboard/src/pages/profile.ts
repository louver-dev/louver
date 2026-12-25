import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";

import { LanguageChoice } from "../components/language-choice.ts";
import { Page } from "../components/page.ts";
import { Upcoming } from "../components/upcoming.ts";
import { Texts } from "../i18n.ts";

export const ProfilePage = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "ProfilePage",
  reads: { i18n: Texts },
}).make({
  head: ({ reads }) => [Head.title(reads.i18n.text("upcoming.profile.title"))],
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { i18n } = html.reads;

    return Page(html, {
      children: [
        html.section
          .class("mb-6")
          .children(
            html.h2
              .class("mb-1.5 font-bold")
              .children(i18n.text("language.label")),
            LanguageChoice(html, {})
          ),
        Upcoming(html, { area: "profile", i18n }),
      ],
      title: i18n.text("upcoming.profile.title"),
    });
  },
});
