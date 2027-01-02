import { Button } from "@louver/ui/button";
import { LouverMark } from "@louver/ui/louver-mark";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Router from "effect/ui/Router";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

import { TellRetry } from "#dashboard/api/tell-retry.ts";
import { Notice } from "#dashboard/components/notice.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { LoadStatusSchema, ProblemSchema } from "./load.ts";
import { PhaseSchema, firstPhase, isWaiting, nextPhase } from "./phase.ts";
import { SizeSchema, StateFrame } from "./state-frame.ts";

const Frame = Html.ref("PageStateFrame", "div");
const Content = Html.ref("PageStateContent", "div");
const RetryButton = Html.ref("PageStateRetry", "button");

const PageStateEvents = UiSchema.TaggedEnum({ Retried: {} });

const Message = UiSchema.TaggedEnum({
  ChangedStatus: {},
  CompletedReadClock: { at: Schema.DateTimeUtc },
  CompletedStraighten: {},
  FinishedOpening: {},
  PressedRetry: {},
  NoticedArrival: { isReturn: Schema.Boolean },
  ProlongedWait: { wait: Schema.Literals(["late", "long"]) },
});

const ModelSchema = Schema.Struct({
  failedAgainAt: Schema.optional(Schema.DateTimeUtc),
  hasPressed: Schema.Boolean,
  isReturn: Schema.optional(Schema.Boolean),
  phase: PhaseSchema,
  problem: ProblemSchema,
  wait: Schema.Literals(["late", "long", "short"]),
});

const Definition = Html.component({
  events: PageStateEvents,
  message: Message,
  model: ModelSchema,
  name: "PageState",
  props: Schema.Struct({ size: SizeSchema, status: LoadStatusSchema }),
  reads: { i18n: Texts },
  restore: false,
  slots: ["page"],
});

const isProblem = Schema.is(ProblemSchema);

const Straighten = Command.make("Straighten", {}, () =>
  Effect.as(Effect.sleep("600 millis"), Message.CompletedStraighten())
);

const ReadClock = Command.make("ReadClock", {}, () =>
  Effect.map(DateTime.now, (at) => Message.CompletedReadClock({ at }))
);

const changeStatus = Definition.update("ChangedStatus", (state) => {
  const { hasPressed, phase, wait } = state.model;
  const { status } = state.props;
  const next = nextPhase(phase, status);

  if (next === "failed") {
    return phase === "retrying" || phase === "opening"
      ? state.run(ReadClock.make())
      : state.evolve({
          phase: next,
          problem: (problem) => (isProblem(status) ? status : problem),
        });
  }

  const changed = state.evolve({
    phase: next,
    wait: isWaiting(phase) ? wait : "short",
  });

  if (next !== "opening") {
    return changed;
  }

  const opening = changed
    .evolve({ hasPressed: false })
    .run(HtmlCommand.waitForAnimations(Frame, () => Message.FinishedOpening()));

  return hasPressed
    ? opening.run(
        HtmlCommand.focus(Content, () => Component.noop, {
          preventScroll: true,
        })
      )
    : opening;
});

const fail = Definition.update("CompletedReadClock", (state, { at }) => {
  const { status } = state.props;

  if (!isProblem(status)) {
    return state.model;
  }

  const failed = state.evolve({
    failedAgainAt: at,
    hasPressed: false,
    phase: "failed",
    problem: status,
  });

  return state.model.phase === "opening"
    ? failed.run(HtmlCommand.focus(RetryButton, () => Component.noop))
    : failed;
});

const note = Definition.fragment(
  (html, { failedAgainAt, phase, problem, wait }: typeof ModelSchema.Type) => {
    const { i18n } = html.reads;
    const hidden = html.span.class("sr-only");

    if (isWaiting(phase)) {
      return {
        late: i18n.text("unavailable.late"),
        long: hidden.children(i18n.text("unavailable.loading")),
        short: "",
      }[wait];
    }

    if (phase !== "failed") {
      return "";
    }

    return failedAgainAt === undefined
      ? hidden.children(i18n.text(`unavailable.${problem}`))
      : html.span.key(DateTime.formatIso(failedAgainAt)).children(
          i18n.text("unavailable.failedAgain", {
            time: DateTime.format(failedAgainAt, {
              locale: i18n.language,
              timeStyle: "short",
              timeZone: i18n.timeZone,
            }),
          })
        );
  }
);

const notice = Definition.fragment(
  (html, { phase, problem }: typeof ModelSchema.Type) => {
    const { i18n } = html.reads;
    const isBusy = isWaiting(phase);

    return Notice(html, {
      action: [
        Button(html, {
          busy: isBusy,
          element: html.button.ref(RetryButton),
          onPress: Message.PressedRetry(),
        }).children(
          LouverMark(html, isBusy ? "loading" : "error"),
          i18n.text("unavailable.retry")
        ),
      ],
      lead: i18n.text(`unavailable.${problem}`),
      size: html.props.size,
      title: i18n.text("unavailable.title"),
    });
  }
);

const windows = {
  failed: "error",
  gone: "open",
  loading: "loading",
  opening: "open",
  retrying: "loading",
  straightening: "loading",
} as const;

const arrival = Subscription.make(
  "Arrival",
  Router.Router.pipe(
    Effect.map(({ location }) =>
      Message.NoticedArrival({ isReturn: location().action === "pop" })
    ),
    Stream.fromEffect
  )
);

const waits = Subscription.make(
  "Wait",
  Stream.make(
    { after: "1 second", wait: "long" } as const,
    { after: "7 seconds", wait: "late" } as const
  ).pipe(
    Stream.mapEffect(({ after, wait }) =>
      Effect.sleep(after).pipe(Effect.as(Message.ProlongedWait({ wait })))
    )
  )
);

/**
 * The content of a page, or why it is not there. Leave the slot `page` empty until the `status` is
 * `ready`, and load the data again on `Retried`. Back ends only when the page is there or cannot
 * load, so it finds the place where the person was. The size `full` is for a page without navigation.
 */
export const PageState = Definition.make({
  head: ({ model, reads }) =>
    model.phase === "failed"
      ? [Head.title(reads.i18n.text("unavailable.title"))]
      : [],
  init: ({ props: { status } }) => ({
    hasPressed: false,
    phase: firstPhase(status),
    problem: isProblem(status) ? status : "unknown",
    wait: "short",
  }),
  onPropsChange: (props, previous) =>
    props.status === previous.status ? undefined : Message.ChangedStatus(),
  subscriptions: ({ model: { isReturn, phase } }) => [
    isWaiting(phase) && waits,
    isReturn === undefined && arrival,
    isWaiting(phase) && isReturn !== false && Router.unsettled,
  ],
  update: {
    ChangedStatus: changeStatus,
    CompletedReadClock: fail,
    CompletedStraighten: (state) => {
      if (state.model.phase !== "straightening") {
        return state.model;
      }

      const next = state.evolve({ phase: "retrying" });

      return isProblem(state.props.status) ? next.run(ReadClock.make()) : next;
    },
    FinishedOpening: (state) =>
      state.evolve({
        phase: (phase) => (phase === "opening" ? "gone" : phase),
      }),
    NoticedArrival: (state, { isReturn }) => state.evolve({ isReturn }),
    PressedRetry: (state) =>
      state
        .evolve({ hasPressed: true, phase: "straightening", wait: "short" })
        .emit(PageStateEvents.Retried())
        .run(TellRetry.make(), Straighten.make()),
    ProlongedWait: (state, { wait }) => state.evolve({ wait }),
  },
  view: (html, model) => {
    const { size } = html.props;
    const { phase } = model;

    return html.div
      .class("relative")
      .attr("aria-busy", isWaiting(phase) ? "true" : undefined)
      .children(
        html.div
          .ref(Content)
          .attr("tabindex", "-1")
          .class("outline-none", isWaiting(phase) && "[&_.state-page]:hidden")
          .children(html.slots.page),
        phase !== "gone" &&
          StateFrame(html, {
            children: [
              phase !== "loading" && notice(html, model),
              html.p
                .attr("role", "status")
                .class("mt-3 min-h-5 text-soft")
                .children(note(html, model)),
            ],
            element: Frame,
            state: windows[phase],
            size,
          })
      );
  },
});
