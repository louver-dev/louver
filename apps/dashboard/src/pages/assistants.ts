import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";

import { AccessOverview } from "../assistants/components/access-overview.ts";
import { Page } from "../components/page.ts";
import { Texts } from "../i18n.ts";

export const AssistantsPage = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "AssistantsPage",
  reads: { i18n: Texts },
}).make({
  head: ({ reads }) => [Head.title(reads.i18n.text("assistants.title"))],
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { i18n } = html.reads;

    return Page(html, {
      children: [
        html.p
          .class("max-w-[68ch] text-pretty text-soft")
          .children(i18n.text("assistants.lead")),
        AccessOverview(html, {}),
      ],
      title: i18n.text("assistants.title"),
    });
  },
});
