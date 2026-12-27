import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { TabEvent, hearTab } from "../session/tab-events.ts";
import { Late } from "./late-pages.ts";

const { Unseen } = TabEvent.cases;

const Message = UiSchema.TaggedEnum({
  HeardUnseen: { unseen: Unseen },
  RequestedCloseMessage: {},
});

const hearUnseen = hearTab(TabEvent.guards.Unseen, (unseen) =>
  Message.HeardUnseen({ unseen })
);

/** Says at the lower edge of the window that the person left before they saw a secret, until they close it. */
export const UnseenNotice = Html.component({
  message: Message,
  model: Schema.Struct({ unseen: Schema.Option(Unseen) }),
  name: "UnseenNotice",
}).make({
  init: () => ({ unseen: Option.none() }),
  subscriptions: () => [hearUnseen],
  update: {
    HeardUnseen: (_state, { unseen }) => ({ unseen: Option.some(unseen) }),
    RequestedCloseMessage: () => ({ unseen: Option.none() }),
  },
  view: (html, model) =>
    html.div
      .attrs({ "aria-atomic": "true", "aria-live": "polite" })
      .class(
        "pointer-events-none fixed inset-x-4 bottom-5 z-2 flex justify-center"
      )
      .children(
        Option.match(model.unseen, {
          onNone: () => false,
          onSome: (unseen) =>
            Late.UnseenMessage(html, {
              onEmit: { RequestedClose: () => Message.RequestedCloseMessage() },
              props: { unseen },
            }),
        })
      ),
});
