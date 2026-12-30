import { Button } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { WatchFlags } from "#dashboard/flags/queries/watch-flags.ts";
import { WatchSegments } from "#dashboard/projects/queries/watch-segments.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { KnownUsesSchema } from "./known-uses.ts";

const Answer = Html.ref("UsesAnswer", "p");

const RetryLists = loadAgain("segments/RetryLists", WatchFlags, WatchSegments);

const Message = UiSchema.TaggedEnum({
  BlurredRetry: {},
  ChangedKnown: {},
  FocusedRetry: {},
  PressedRetry: {},
});

const canRetry = Schema.is(Schema.Literals(["failed", "retrying"]));

/**
 * Says the `answer` about the flags that use a segment once `all` of them are known. Before that, it
 * says that they load, or that they did not load, and lets the person try again. A retry that the page
 * starts by itself does not change the words.
 */
export const UsesAnswer = Html.component({
  message: Message,
  model: Schema.Struct({
    hasFailed: Schema.Boolean,
    hasPressed: Schema.Boolean,
    isOnRetry: Schema.Boolean,
  }),
  name: "UsesAnswer",
  props: Schema.Struct({
    answer: Schema.String,
    /** Whether the words beside it say the answer too. Then it says it only after the flags did not load, as the result of the retry. */
    isSaidBeside: Schema.optional(Schema.Boolean),
    known: KnownUsesSchema,
  }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: ({ props: { known } }) => ({
    hasFailed: canRetry(known),
    hasPressed: false,
    isOnRetry: false,
  }),
  onPropsChange: ({ known }, previous) =>
    known === previous.known ? undefined : Message.ChangedKnown(),
  update: {
    BlurredRetry: (state) => state.evolve({ isOnRetry: false }),
    ChangedKnown: (state) => {
      const { known } = state.props;

      const next = state.evolve({
        hasFailed: (hasFailed) => hasFailed || canRetry(known),
        hasPressed: (hasPressed) => hasPressed && known === "retrying",
      });

      return state.model.isOnRetry && !canRetry(known)
        ? next
            .evolve({ isOnRetry: false })
            .run(HtmlCommand.focus(Answer, () => Component.noop))
        : next;
    },
    FocusedRetry: (state) => state.evolve({ isOnRetry: true }),
    PressedRetry: (state) =>
      state.evolve({ hasPressed: true }).run(RetryLists.make()),
  },
  view: (html, { hasFailed, hasPressed }) => {
    const { answer, isSaidBeside = false, known } = html.props;
    const { i18n } = html.reads;
    const { text } = segmentsTexts(i18n);
    const isLoading = !canRetry(known) || hasPressed;
    const result = isSaidBeside && !hasFailed ? "" : answer;
    const missing = text(isLoading ? "uses.loading" : "uses.failed");

    return html.div.children(
      html.p
        .ref(Answer)
        .attrs({ role: "status", tabindex: "-1" })
        .class("text-pretty outline-none")
        .children(known === "all" ? result : missing),
      canRetry(known) &&
        Button(html, {
          busy: known === "retrying",
          element: html.button
            .on("focus", Message.FocusedRetry())
            .on("blur", Message.BlurredRetry()),
          onPress: Message.PressedRetry(),
        })
          .class("mt-2")
          .children(i18n.text("unavailable.retry"))
    );
  },
});
