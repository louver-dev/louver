import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import {
  MissedSchema,
  TabEvent,
  hearTab,
} from "#dashboard/session/tab-events.ts";
import { Late } from "#dashboard/workspace/page/late-pages.ts";

const Message = UiSchema.TaggedEnum({
  HeardMissed: { missed: MissedSchema },
  RequestedCloseMessage: { missed: MissedSchema },
});

const hearMissed = hearTab(Schema.is(MissedSchema), (missed) =>
  Message.HeardMissed({ missed })
);

const keyOf = (missed: typeof MissedSchema.Type) =>
  TabEvent.guards.Unsaved(missed)
    ? "unsaved"
    : `${missed.thing} ${missed.isKept} ${missed.name}`;

/** Says at the lower edge of the window what the person did not see because they left too early, until they close it. The same news shows only once. */
export const UnseenNotice = Html.component({
  message: Message,
  model: Schema.Struct({ all: Schema.Array(MissedSchema) }),
  name: "UnseenNotice",
}).make({
  init: () => ({ all: [] }),
  subscriptions: () => [hearMissed],
  update: {
    HeardMissed: ({ model }, { missed }) => ({
      all: Arr.dedupe([...model.all, missed]),
    }),
    RequestedCloseMessage: ({ model }, { missed }) => ({
      all: Arr.filter(model.all, (one) => !Equal.equals(one, missed)),
    }),
  },
  view: (html, { all }) =>
    html.div
      .attr("aria-live", "polite")
      .class(
        "pointer-events-none fixed inset-x-4 bottom-5 z-2 flex flex-col items-center gap-2"
      )
      .children(
        Arr.map(all, (missed) =>
          Late.UnseenMessage(html, {
            key: keyOf(missed),
            onEmit: {
              RequestedClose: () => Message.RequestedCloseMessage({ missed }),
            },
            props: { missed },
          })
        )
      ),
});
