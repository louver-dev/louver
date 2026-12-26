import { IconButton } from "@louver/ui/button";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { TabEvent, hearTab } from "../session/tab-events.ts";
import { unseenTexts } from "../texts/areas/unseen/unseen-texts.ts";
import { Texts } from "../texts/i18n.ts";

const { Unseen } = TabEvent.cases;

const Message = UiSchema.TaggedEnum({
  Closed: {},
  Heard: { unseen: Unseen },
});

const hearUnseen = hearTab(TabEvent.guards.Unseen, (unseen) =>
  Message.Heard({ unseen })
);

const keyOf = ({ isKept, thing }: typeof Unseen.Type) =>
  thing !== "link" && isKept ? (`${thing}Kept` as const) : thing;

/** Says at the lower edge of the window that the person left before they saw a secret, until they close it. */
export const UnseenNotice = Html.component({
  message: Message,
  model: Schema.Struct({ unseen: Schema.Option(Unseen) }),
  name: "UnseenNotice",
  reads: { i18n: Texts },
}).make({
  init: () => ({ unseen: Option.none() }),
  subscriptions: () => [hearUnseen],
  update: {
    Closed: () => ({ unseen: Option.none() }),
    Heard: (_state, { unseen }) => ({ unseen: Option.some(unseen) }),
  },
  view: (html, model) => {
    const { text } = unseenTexts(html.reads.i18n);

    return html.div
      .attrs({ "aria-atomic": "true", "aria-live": "polite" })
      .class(
        "pointer-events-none fixed inset-x-4 bottom-5 z-2 flex justify-center"
      )
      .children(
        Option.match(model.unseen, {
          onNone: () => false,
          onSome: (unseen) =>
            html.div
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
                  onPress: Message.Closed(),
                })
              ),
        })
      );
  },
});
