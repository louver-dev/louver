import * as Num from "effect/Number";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { AccessOverview } from "../assistants/components/access-overview.ts";
import { guardedSection } from "../components/page-state/guarded-section.ts";
import { Page } from "../components/page.ts";
import { Texts } from "../texts/i18n.ts";

const Message = UiSchema.TaggedEnum({ Retried: {} });

export const AssistantsPage = Html.component({
  message: Message,
  model: Schema.Struct({ attempt: Schema.Natural }),
  name: "AssistantsPage",
  reads: { i18n: Texts },
}).make({
  head: ({ reads }) => [Head.title(reads.i18n.text("assistants.title"))],
  init: () => ({ attempt: 0 }),
  update: {
    Retried: (state) => state.evolve({ attempt: Num.increment }),
  },
  view: (html, { attempt }) => {
    const { i18n } = html.reads;

    return Page(html, {
      children: [
        html.p
          .class("max-w-[68ch] text-pretty text-soft")
          .children(i18n.text("assistants.lead")),
        guardedSection(html, AccessOverview(html, {}), {
          attempt,
          onRetry: Message.Retried(),
        }),
      ],
      title: i18n.text("assistants.title"),
    });
  },
});
