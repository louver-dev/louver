import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";

import { Entrance } from "../components/entrance/entrance.ts";
import { Upcoming } from "../components/upcoming.ts";
import { Texts } from "../i18n.ts";

export const ConsentPage = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "ConsentPage",
  reads: { i18n: Texts },
}).make({
  head: ({ reads }) => [Head.title(reads.i18n.text("upcoming.consent.title"))],
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { i18n } = html.reads;

    return Entrance(html, {
      children: [
        html.h1
          .class("mb-3.5 text-4xl font-bold tracking-[-0.03em]")
          .children(i18n.text("upcoming.consent.title")),
        Upcoming(html, { area: "consent", i18n }),
      ],
      stage: "rest",
    });
  },
});
