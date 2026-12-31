import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { LoadStatusSchema } from "#dashboard/components/page-state/load.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";

const Events = UiSchema.TaggedEnum({ PressedRetry: {} });

const Message = UiSchema.TaggedEnum({ ChangedStatus: {}, PressedRetry: {} });

/**
 * Takes the place of something that does not exist, or that somebody deletes while its page is open.
 * The slot `missing` says so. An answer from before can be old, and the thing may be new: only with
 * the status `ready` it does not exist.
 */
export const MissingItem = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({ isMissing: Schema.Boolean }),
  name: "MissingItem",
  props: Schema.Struct({ status: LoadStatusSchema }),
  restore: false,
  slots: ["missing"],
}).make({
  init: ({ props }) => ({ isMissing: props.status === "ready" }),
  onPropsChange: () => Message.ChangedStatus(),
  update: {
    ChangedStatus: (state) =>
      state.evolve({
        isMissing: (isMissing) => isMissing || state.props.status === "ready",
      }),
    PressedRetry: (state) => state.emit(Events.PressedRetry()),
  },
  view: (html, { isMissing }) =>
    html.div.children(
      isMissing
        ? html.slots.missing
        : PageState(html, {
            onEmit: { Retried: () => Message.PressedRetry() },
            props: { size: "page", status: html.props.status },
          })
    ),
});
