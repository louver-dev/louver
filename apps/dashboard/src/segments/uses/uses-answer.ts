import { UsesQuestionSchema } from "@louver/contracts/flag/list/segment-uses";
import { Button } from "@louver/ui/button";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";

import { TellRetry } from "#dashboard/api/tell-retry.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import {
  KeptCurrent,
  answerState,
} from "#dashboard/projects/components/kept-current.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { FindUses } from "#dashboard/projects/queries/segments/find-uses.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Answer = Html.ref("UsesAnswer", "p");

const RefreshUses = loadAgain("segments/RefreshUses", FindUses);

const Message = UiSchema.TaggedEnum({
  BlurredRetry: {},
  ChangedKnown: {},
  FailedUses: {},
  FocusedRetry: {},
  FoundOutdated: {},
  PressedRetry: {},
});

const canRetry = (state: ReturnType<typeof answerState>) =>
  Arr.contains(["failed", "retrying"], state);

/**
 * Says the `answer` about the flags that use a segment once `FindUses` has them, and keeps them
 * current. Before that, it says that they load, or that they did not load, and lets the person try
 * again. A retry that the page starts by itself does not change the words.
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
    question: UsesQuestionSchema,
  }),
  queries: {
    uses: {
      args: ({ props }) => props.question,
      onChange: () => Message.ChangedKnown(),
      query: FindUses,
      restore: false,
    },
    version: {
      args: ({ props: { question } }) => ({ projectId: question.projectId }),
      query: WatchVersion,
      restore: false,
    },
  },
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({ hasFailed: false, hasPressed: false, isOnRetry: false }),
  update: {
    BlurredRetry: (state) => state.evolve({ isOnRetry: false }),
    ChangedKnown: (state) => {
      const { uses, version } = state.queries;
      const known = answerState({ newest: version, shown: uses });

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
    FailedUses: (state) =>
      state.run(
        loadAgain(
          "segments/RepeatUses",
          FindUses.entry(state.props.question)
        ).make()
      ),
    FocusedRetry: (state) => state.evolve({ isOnRetry: true }),
    FoundOutdated: (state) => state.run(RefreshUses.make()),
    PressedRetry: (state) =>
      state
        .evolve({ hasPressed: true })
        .run(
          loadAgain(
            "segments/RetryUses",
            FindUses.entry(state.props.question),
            WatchVersion
          ).make(),
          TellRetry.make()
        ),
  },
  view: (html, { hasFailed, hasPressed }) => {
    const { answer, isSaidBeside = false } = html.props;
    const { uses, version } = html.queries;
    const { i18n } = html.reads;
    const { text } = segmentsTexts(i18n);
    const known = answerState({ newest: version, shown: uses });
    const isKnown = Arr.contains(["current", "old"], known);
    const isLoading = !canRetry(known) || hasPressed;
    const result = isSaidBeside && !hasFailed ? "" : answer;
    const missing = text(isLoading ? "uses.loading" : "uses.failed");

    return html.div.children(
      KeptCurrent(html, {
        newest: version,
        onFailed: Message.FailedUses(),
        onOutdated: Message.FoundOutdated(),
        shown: uses,
      }),
      html.p
        .ref(Answer)
        .attrs({ role: "status", tabindex: "-1" })
        .class("text-pretty outline-none")
        .children(isKnown ? result : missing),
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
