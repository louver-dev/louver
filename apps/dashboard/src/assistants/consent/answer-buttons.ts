import { Button } from "@louver/ui/button";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Html from "effect/ui/html/Html";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

import { BusyStatus } from "#dashboard/components/form/busy-status.ts";
import { consentTexts } from "#dashboard/texts/areas/consent/consent-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const readyAfter = "500 millis";

const Message = UiSchema.TaggedEnum({
  BecameReady: {},
  FocusedWindow: {},
  PressedAnswer: { isAllowed: Schema.Boolean },
});

const AnswerEvents = UiSchema.TaggedEnum({
  AnsweredRequest: { isAllowed: Schema.Boolean },
});

/**
 * The buttons that refuse and allow access. They wait half a second when they appear, also after
 * Back, and each time the window gets the focus. Another website can close its own window between
 * the two clicks of a double click, and without the wait the second click would allow the access.
 * While `isBlocked`, the person can only refuse. The page says why.
 */
export const AnswerButtons = Html.component({
  events: AnswerEvents,
  message: Message,
  model: Schema.Struct({ focuses: Schema.Natural, isReady: Schema.Boolean }),
  name: "AnswerButtons",
  props: Schema.Struct({
    isBlocked: Schema.Boolean,
    isSending: Schema.Boolean,
  }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({ focuses: 0, isReady: false }),
  subscriptions: ({ model }) => [
    HtmlSubscription.onWindow("focus", () => Message.FocusedWindow()),
    !model.isReady &&
      Subscription.make("Wait", model.focuses, () =>
        Effect.sleep(readyAfter).pipe(
          Effect.as(Message.BecameReady()),
          Stream.fromEffect
        )
      ),
  ],
  update: {
    BecameReady: (state) => state.evolve({ isReady: true }),
    FocusedWindow: (state) =>
      state.evolve({ focuses: Num.increment, isReady: false }),
    PressedAnswer: (state, answer) =>
      state.emit(AnswerEvents.AnsweredRequest(answer)),
  },
  view: (html, { isReady }) => {
    const { isBlocked, isSending } = html.props;
    const texts = consentTexts(html.reads.i18n);

    const button = (isAllowed: boolean) =>
      Button(html, {
        busy: isSending || !isReady || (isAllowed && isBlocked),
        onPress: Message.PressedAnswer({ isAllowed }),
        size: "large",
        variant: isAllowed ? "primary" : "framed",
      })
        .class("flex-1")
        .children(texts.text(isAllowed ? "allow" : "refuse"));

    return html.div.class("mt-6 flex flex-wrap gap-2").children(
      BusyStatus(html, {
        i18n: html.reads.i18n,
        isBusy: isSending,
      }),
      button(false),
      button(true)
    );
  },
});
