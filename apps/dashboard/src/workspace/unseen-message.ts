import { IconButton } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { MissedSchema, TabEvent } from "#dashboard/session/tab-events.ts";
import { unseenTexts } from "#dashboard/texts/areas/unseen/unseen-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Events = UiSchema.TaggedEnum({ RequestedClose: {} });
const Message = UiSchema.TaggedEnum({ PressedClose: {} });

const textOf = (missed: typeof MissedSchema.Type) => {
  if (TabEvent.guards.Unsaved(missed)) {
    return { key: "unsaved", name: "" } as const;
  }

  const { isKept, name, thing } = missed;

  return isKept && (thing === "sdkKey" || thing === "token")
    ? ({ name, key: `${thing}Kept` } as const)
    : ({ name, key: thing } as const);
};

/** What the person has to know about something that they did not see. */
export const UnseenMessage = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({}),
  name: "UnseenMessage",
  props: Schema.Struct({ missed: MissedSchema }),
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: { PressedClose: (state) => state.emit(Events.RequestedClose()) },
  view: (html) => {
    const { key, name } = textOf(html.props.missed);
    const { text } = unseenTexts(html.reads.i18n);

    return html.div
      .class(
        "pointer-events-auto flex max-w-140 items-start gap-3 rounded-lg border border-edge bg-panel py-3 ps-4 pe-2 shadow-lg"
      )
      .children(
        html.p
          .class("min-w-0 py-1 text-pretty wrap-anywhere")
          .children(text(key, { name })),
        IconButton(html, {
          icon: "close",
          label: text("close"),
          onPress: Message.PressedClose(),
        })
      );
  },
});
