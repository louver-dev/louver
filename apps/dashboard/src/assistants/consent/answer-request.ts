import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";

import { LouverClient } from "../../api/services/louver-client.ts";
import { Entrance } from "../../components/entrance/entrance.ts";
import { PageHeading } from "../../components/page-heading.ts";
import { loadAgain, loadStatus } from "../../components/page-state/load.ts";
import { PageState } from "../../components/page-state/page-state.ts";
import { ReloadPage } from "../../components/reload-page.ts";
import { onSignedOut } from "../../session/on-signed-out.ts";
import { GetCurrentUser } from "../../session/queries/get-current-user.ts";
import { showUser } from "../../session/show-user.ts";
import { Texts } from "../../texts/i18n.ts";
import { GetApplicant } from "../queries/get-applicant.ts";
import { Consent } from "../services/consent.ts";
import { AnswerButtons } from "./answer-buttons.ts";
import { Applicant } from "./applicant.ts";
import { AnswerMessage } from "./messages.ts";
import { RequestNotice, focusNotice } from "./request-notice.ts";
import { SendAnswer } from "./send-answer.ts";

const Retry = loadAgain(GetApplicant, GetCurrentUser);

const AnswerRequestNoDeps = Html.component({
  message: AnswerMessage,
  model: Schema.Struct({
    hasFailed: Schema.Boolean,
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
    user: {
      args: () => ({}),
      onChange: onSignedOut(() => AnswerMessage.LostSession()),
      query: GetCurrentUser,
    },
  },
  reads: { i18n: Texts },
}).make({
  init: () => ({
    hasFailed: false,
    outcome: "open",
  }),
  subscriptions: ({ queries }) => [
    AsyncResult.value(queries.user).pipe(
      Option.match({ onNone: () => false, onSome: ({ id }) => showUser(id) })
    ),
  ],
  update: {
    Answered: (state, { href, isAllowed }) =>
      state
        .evolve({ outcome: isAllowed ? "allowed" : "refused" })
        .run(focusNotice, Router.Load.make({ href }).pipe(Command.asNoop)),
    Failed: (state) => state.evolve({ hasFailed: true }),
    LostRequest: (state) => state.evolve({ outcome: "lost" }).run(focusNotice),
    LostSession: (state) => state.run(ReloadPage.make().pipe(Command.asNoop)),
    PressedAnswer: (state, { isAllowed }) =>
      state.evolve({ hasFailed: false }).run(SendAnswer.make({ isAllowed })),
    PressedRetry: (state) => state.run(Retry.make()),
  },
  view: (html, { hasFailed, outcome }) => {
    const { i18n } = html.reads;
    const { applicant, user } = html.queries;

    const isUnknown = AsyncResult.error(applicant).pipe(
      Option.exists(({ _tag }) => _tag === "Rejected")
    );

    if (outcome !== "open" || isUnknown) {
      return RequestNotice(html, {
        i18n,
        outcome: outcome === "open" ? "lost" : outcome,
      });
    }

    const page = Option.all({
      applicant: AsyncResult.value(applicant),
      user: AsyncResult.value(user),
    }).pipe(
      Option.map((known) => {
        const isRunning = html.isRunning(SendAnswer);

        return Entrance(html, {
          children: [
            PageHeading(html)
              .class("text-4xl font-bold tracking-[-0.03em] text-balance")
              .children(i18n.text("consent.title")),
            Applicant(html, { ...known, i18n, request: html.props }),
            AnswerButtons(html, {
              onEmit: {
                Answered: ({ isAllowed }) =>
                  AnswerMessage.PressedAnswer({ isAllowed }),
              },
              props: { isSending: isRunning },
            }),
            html.p
              .attr("role", "alert")
              .class("min-h-7.5 pt-2.5 text-sm text-danger")
              .children(hasFailed && i18n.text("form.unavailable")),
          ],
          stage: isRunning ? "checking" : "rest",
        });
      }),
      Option.getOrUndefined
    );

    return PageState(html, {
      onEmit: { Retried: () => AnswerMessage.PressedRetry() },
      props: { size: "full", status: loadStatus(applicant, user) },
      slots: { page },
    });
  },
});

/** Asks the user whether an assistant may act for them, and leads back to the assistant with the answer. */
export const AnswerRequest = AnswerRequestNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      GetApplicant.layer,
      GetCurrentUser.layer.pipe(Layer.provide(LouverClient.layer)),
      ReloadPage.layer,
      SendAnswer.layer
    ).pipe(Layer.provide(Consent.layer))
  )
);
