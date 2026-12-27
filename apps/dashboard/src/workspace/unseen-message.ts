import { IconButton } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { TabEvent } from "../session/tab-events.ts";
import { unseenTexts } from "../texts/areas/unseen/unseen-texts.ts";
import { Texts } from "../texts/i18n.ts";

const { Unseen } = TabEvent.cases;

const Events = UiSchema.TaggedEnum({ RequestedClose: {} });
const Message = UiSchema.TaggedEnum({ PressedClose: {} });

const keyOf = ({ isKept, thing }: typeof Unseen.Type) =>
  thing !== "link" && isKept ? (`${thing}Kept` as const) : thing;

/** What the person has to know about a secret that they did not see. */
export const UnseenMessage = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({}),
  name: "UnseenMessage",
  props: Schema.Struct({ unseen: Unseen }),
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: { PressedClose: (state) => state.emit(Events.RequestedClose()) },
  view: (html) => {
    const { unseen } = html.props;
    const { text } = unseenTexts(html.reads.i18n);

    return html.div
      .class(
        "pointer-events-auto flex max-w-140 items-start gap-3 rounded-lg border border-edge bg-panel py-3 ps-4 pe-2 shadow-lg"
      )
      .children(
        html.p
          .class("min-w-0 py-1 text-pretty wrap-anywhere")
          .children(text(keyOf(unseen), { name: unseen.name })),
        IconButton(html, {
          icon: "close",
          label: text("close"),
          onPress: Message.PressedClose(),
        })
      );
  },
});
