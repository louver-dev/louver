import { ErrorText } from "@louver/ui/error-text";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";

import {
  chosenState,
  limitsQueries,
} from "#dashboard/assistants/limits/chosen-state.ts";
import { LimitsForm } from "#dashboard/assistants/limits/limits-form.ts";
import type { LimitsFormState } from "#dashboard/assistants/limits/limits-form.ts";
import { GetApplicant } from "#dashboard/assistants/queries/get-applicant.ts";
import { Entrance } from "#dashboard/components/entrance/entrance.ts";
import { loadStatus } from "#dashboard/components/page-state/load.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import { ReloadPage } from "#dashboard/components/reload-page.ts";
import { onSignedOut } from "#dashboard/session/on-signed-out.ts";
import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";
import { showUser } from "#dashboard/session/show-user.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { AnswerButtons } from "./answer-buttons.ts";
import { Applicant } from "./applicant.ts";
import { AnswerMessage } from "./messages.ts";
import { RequestNotice, focusNotice } from "./request-notice.ts";
import { SendAnswer } from "./send-answer.ts";
import { ConsentServices, RetryRequest } from "./services.ts";

const projectQueries = limitsQueries(
  ({
    model: { limits },
  }: {
    readonly model: { readonly limits: LimitsFormState };
  }) => Option.some(limits)
);

const AnswerRequestNoDeps = Html.component({
  message: AnswerMessage,
  model: Schema.Struct({
    hasFailed: Schema.Boolean,
    limits: LimitsForm.Schema,
    outcome: Schema.Literals(["allowed", "lost", "open", "refused"]),
  }),
  name: "AnswerRequest",
  props: Schema.Struct({
    client_id: Schema.String,
    redirect_uri: Schema.optional(Schema.String),
    scope: Schema.optional(Schema.String),
  }),
  queries: {
    applicant: {
      args: ({ props }) => ({ clientId: props.client_id }),
      onChange: onSignedOut(() => AnswerMessage.LostSession()),
      query: GetApplicant,
    },
    chosen: {
      ...projectQueries.chosen,
      onChange: onSignedOut(() => AnswerMessage.LostSession()),
    },
    newest: projectQueries.newest,
    projects: {
      ...projectQueries.projects,
      onChange: onSignedOut(() => AnswerMessage.LostSession()),
    },
    user: {
      args: () => ({}),
      onChange: onSignedOut(() => AnswerMessage.LostSession()),
      query: GetCurrentUser,
    },
  },
  reads: { i18n: Texts },
  restore: (model) => ({
    ...model,
    limits: LimitsForm.restore(model.limits),
  }),
}).make({
  init: () => ({
    hasFailed: false,
    limits: LimitsForm.init(),
    outcome: "open",
  }),
  subscriptions: ({ queries }) => [
    AsyncResult.value(queries.user).pipe(
      Option.match({ onNone: () => false, onSome: ({ id }) => showUser(id) })
    ),
  ],
  update: {
    AnsweredRequest: (state, { isAllowed }) => {
      const next = state.evolve({ hasFailed: false });

      if (!isAllowed) {
        return next.run(SendAnswer.make({ limits: Option.none() }));
      }

      const known = chosenState(state.model.limits, state.queries);
      const form = LimitsForm.submit(state.model.limits, known);
      const limits = LimitsForm.value(form, known);

      const checked = next.evolve({ limits: () => form });

      return Option.isSome(limits)
        ? checked.run(SendAnswer.make({ limits }))
        : checked;
    },
    ChangedLimits: (state, { change }) =>
      state.evolve({ limits: (form) => LimitsForm.change(form, change) }),
    FailedSendAnswer: (state) => state.evolve({ hasFailed: true }),
    LostRequest: (state) => state.evolve({ outcome: "lost" }).run(focusNotice),
    LostSession: (state) => state.run(ReloadPage.make().pipe(Command.asNoop)),
    PressedRetry: (state) => state.run(RetryRequest.make()),
    SucceededSendAnswer: (state, { href, isAllowed }) =>
      state
        .evolve({ outcome: isAllowed ? "allowed" : "refused" })
        .run(focusNotice, Router.Load.make({ href }).pipe(Command.asNoop)),
  },
  view: (html, { hasFailed, limits, outcome }) => {
    const { i18n } = html.reads;
    const { applicant, projects, user } = html.queries;

    const isUnknown = AsyncResult.error(applicant).pipe(
      Option.exists(({ _tag }) => _tag === "Rejected")
    );

    if (outcome !== "open" || isUnknown) {
      return RequestNotice(html, {
        i18n,
        outcome: outcome === "open" ? "lost" : outcome,
      });
    }

    const status = AsyncResult.isFailure(projects)
      ? loadStatus(applicant, user)
      : loadStatus(applicant, projects, user);

    const page = Option.all({
      applicant: AsyncResult.value(applicant),
      user: AsyncResult.value(user),
    }).pipe(
      Option.filter(() => status === "ready"),
      Option.map((loaded) => {
        const known = chosenState(limits, html.queries);
        const isRunning = html.isRunning(SendAnswer);

        return Entrance(html, {
          children: [
            Applicant(html, {
              ...loaded,
              i18n,
              known,
              answers: html.queries,
              form: limits,
              onChange: (change) => AnswerMessage.ChangedLimits({ change }),
              onRetry: AnswerMessage.PressedRetry(),
              request: html.props,
            }),
            AnswerButtons(html, {
              onEmit: {
                AnsweredRequest: ({ isAllowed }) =>
                  AnswerMessage.AnsweredRequest({ isAllowed }),
              },
              props: {
                isBlocked: known.isBlocked,
                isSending: isRunning,
              },
            }),
            html.div
              .class("min-h-7.5 pt-2.5 text-sm")
              .children(
                ErrorText(html).children(
                  hasFailed && i18n.text("form.unanswered")
                )
              ),
          ],
          stage: isRunning ? "checking" : "rest",
        });
      }),
      Option.getOrUndefined
    );

    return PageState(html, {
      onEmit: { Retried: () => AnswerMessage.PressedRetry() },
      props: { status, size: "full" },
      slots: { page },
    });
  },
});

/** Asks the user whether an assistant may act for them, and leads back to the assistant with the answer. */
export const AnswerRequest = AnswerRequestNoDeps.pipe(
  Component.provide(ConsentServices)
);
