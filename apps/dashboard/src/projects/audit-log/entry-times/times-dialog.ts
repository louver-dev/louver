import { EntryTimeSchema } from "@louver/contracts/audit/entry-times";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Query from "effect/ui/Query";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

import { hasArrived } from "#dashboard/api/known-items.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { whenOpened } from "#dashboard/components/form/dialog-form.ts";
import { SayUnsaved } from "#dashboard/session/take-back.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { GetEntryTimes, savedTimes } from "./get-entry-times.ts";
import {
  PickedTimesSchema,
  changesIn,
  nothingPicked,
  pickTime,
  sendTimes,
  settleTimes,
} from "./picked-times.ts";
import { RunSetTimes } from "./run-set-times.ts";
import { TimesQuestion } from "./times-question.ts";

const KindSchema = Schema.Literals(["signIns", "others"]);

const Events = UiSchema.TaggedEnum({ RequestedClose: {} });

const Message = UiSchema.TaggedEnum({
  AskedAgain: {},
  FailedRunSetTimes: { opening: Schema.Natural },
  HeardAnswer: {},
  Opened: {},
  PickedTime: { kind: KindSchema, time: EntryTimeSchema },
  RequestedClose: {},
  SubmittedForm: {},
  SucceededRunSetTimes: { opening: Schema.Natural },
  WaitedLong: {},
});

const AskAgain = Command.make("audit-log/AskTimesAgain", {}, () =>
  Query.invalidate(GetEntryTimes).pipe(Effect.as(Message.AskedAgain()))
);

type Answer = Query.Result<typeof GetEntryTimes>;

const canSettle = ({
  model,
  queries,
}: {
  readonly model: { readonly hasAsked: boolean };
  readonly queries: { readonly answer: Answer };
}) => model.hasAsked && hasArrived(queries.answer);

const isOpenSince = (
  state: {
    readonly model: { readonly opening: number };
    readonly props: { readonly isOpen: boolean };
  },
  opening: number
) => state.props.isOpen && state.model.opening === opening;

const TimesDialogNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    hasAsked: Schema.Boolean,
    hasFailed: Schema.Boolean,
    opening: Schema.Natural,
    times: PickedTimesSchema,
  }),
  name: "TimesDialog",
  props: Schema.Struct({ isOpen: Schema.Boolean }),
  queries: {
    answer: {
      args: ({ model }) => changesIn(model.times),
      query: GetEntryTimes,
    },
  },
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({
    hasAsked: false,
    hasFailed: false,
    opening: 0,
    times: nothingPicked,
  }),
  onPropsChange: whenOpened(() => Message.Opened()),
  subscriptions: (state) => [
    canSettle(state) &&
      Subscription.make("Answer", "after a save", () =>
        Stream.succeed(Message.HeardAnswer())
      ),
  ],
  update: {
    AskedAgain: (state) =>
      state.evolve({
        hasAsked: ["saved", "unsure"].includes(state.model.times.stage),
      }),
    FailedRunSetTimes: (state, { opening }) =>
      isOpenSince(state, opening)
        ? state
            .evolve({
              hasFailed: true,
              times: (times) => ({ ...times, stage: "unsure" }),
            })
            .run(AskAgain.make())
        : state.run(SayUnsaved.make()),
    HeardAnswer: (state) => {
      if (!canSettle(state)) {
        return state.model;
      }

      const times = settleTimes(
        state.model.times,
        savedTimes(state.queries.answer)
      );

      const isSettled = Equal.equals(times.picked, state.model.times.picked);

      const next = state.evolve({
        hasAsked: false,
        hasFailed: (hasFailed) => hasFailed && !isSettled,
        times: () => times,
      });

      return Equal.equals(times.picked, {})
        ? next.emit(Events.RequestedClose())
        : next;
    },
    Opened: (state) =>
      state
        .set({
          hasAsked: false,
          hasFailed: false,
          opening: state.model.opening + 1,
          times: nothingPicked,
        })
        .run(AskAgain.make()),
    PickedTime: (state, { kind, time }) =>
      state.evolve({
        hasFailed: false,
        times: (times) =>
          pickTime(times, {
            kind,
            time,
            saved: savedTimes(state.queries.answer),
          }),
      }),
    RequestedClose: (state) => state.emit(Events.RequestedClose()),
    SubmittedForm: (state) => {
      const { opening, times } = state.model;
      const sending = sendTimes(times);

      return state.evolve({ hasFailed: false, times: () => sending }).run(
        RunSetTimes.make(changesIn(sending)).pipe(
          Command.match({
            onFailure: () => Message.FailedRunSetTimes({ opening }),
            onSuccess: () => Message.SucceededRunSetTimes({ opening }),
          })
        )
      );
    },
    SucceededRunSetTimes: (state, { opening }) => {
      if (!isOpenSince(state, opening)) {
        return state.model;
      }

      return Equal.equals(state.model.times.picked, {})
        ? state.emit(Events.RequestedClose())
        : state
            .evolve({ times: (times) => ({ ...times, stage: "saved" }) })
            .run(AskAgain.make());
    },
    WaitedLong: (state) => state.run(AskAgain.make()),
  },
  view: (html, { hasFailed, times }) =>
    TimesQuestion(html, {
      hasFailed,
      times,
      answer: html.queries.answer,
      i18n: html.reads.i18n,
      isBusy: html.isRunning(RunSetTimes),
      isOpen: html.props.isOpen,
      onClose: Message.RequestedClose(),
      onPick: Message.PickedTime,
      onRetry: Message.WaitedLong(),
      onSubmit: Message.SubmittedForm(),
    }),
});

/**
 * Asks how long the entries of the audit log stay, and says how many entries a shorter time deletes. Put it on
 * the page when it opens for the first time, because it loads the times at once.
 */
export const TimesDialog = TimesDialogNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      RunSetTimes.live,
      GetEntryTimes.layer.pipe(Layer.provide(LouverClient.layer))
    )
  )
);
