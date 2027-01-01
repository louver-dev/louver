import { Button } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { TellRetry } from "#dashboard/api/tell-retry.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Events = UiSchema.TaggedEnum({ Retried: {} });
const Message = UiSchema.TaggedEnum({ PressedRetry: {} });

/** The button "Try again" after an error. Load the data again on `Retried`. If the server has another error, the person reads its ID. */
export const RetryButton = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({}),
  name: "RetryButton",
  props: Schema.Struct({ isBusy: Schema.Boolean }),
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: {
    PressedRetry: (state) => state.emit(Events.Retried()).run(TellRetry.make()),
  },
  view: (html) =>
    Button(html, {
      busy: html.props.isBusy,
      onPress: Message.PressedRetry(),
    }).children(html.reads.i18n.text("unavailable.retry")),
});
