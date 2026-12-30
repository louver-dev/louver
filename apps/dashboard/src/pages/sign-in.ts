import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "../api/services/louver-client.ts";
import {
  RequestNotice,
  focusNotice,
} from "../assistants/consent/request-notice.ts";
import { loadAgain, loadStatus } from "../components/page-state/load.ts";
import { PageState } from "../components/page-state/page-state.ts";
import { NoticeSchema } from "../domain/session/notice.ts";
import { CredentialsPage } from "../session/credentials/credentials-page.ts";
import { prepareNextPage } from "../session/credentials/prepare-next-page.ts";
import { UnopenedPage } from "../session/credentials/unopened-page.ts";
import { IsSetUp } from "../session/queries/is-set-up.ts";
import { RememberSetUp } from "../session/queries/remember-set-up.ts";
import { AtRightAddress } from "../session/right-address.ts";
import { Texts } from "../texts/i18n.ts";

const Message = UiSchema.TaggedEnum({
  AdmittedUser: {},
  FinishedOpening: {},
  PressedRetry: {},
  ReturnedToAssistant: { href: Schema.String },
  StayedHere: { href: Schema.String },
});

const opensAnApp = (href: string) => !/^(?:https?:|\/)/u.test(href);

const WaitForLoad = Command.make(
  "session/WaitForLoad",
  { args: { href: Schema.String } },
  ({ href }) =>
    Effect.as(Effect.sleep("10 seconds"), Message.StayedHere({ href }))
);

const RetrySignIn = loadAgain("session/RetrySignIn", IsSetUp);

const SignInEvents = UiSchema.TaggedEnum({
  AdmittedUser: {},
  FinishedOpening: {},
});

/** Signs in, or creates the first user of a new installation. `AdmittedUser` says that the user is signed in: show the next page under this one. `FinishedOpening` says that this page is out of sight. */
export const SignInPage = Html.component({
  events: SignInEvents,
  message: Message,
  model: Schema.Struct({
    isAtAssistant: Schema.Boolean,
    /** Whether this page just let the first user in. It keeps the form of the setup until it is out of sight. */
    isSettingUp: Schema.Boolean,
    unopened: Schema.Option(Schema.String),
  }),
  name: "SignInPage",
  props: Schema.Struct({ notice: Schema.optional(NoticeSchema) }),
  queries: { isSetUp: { args: () => ({}), query: IsSetUp } },
  reads: { i18n: Texts },
  restore: (model) => ({ ...model, unopened: Option.none() }),
})
  .make({
    head: ({ model, reads }) =>
      Option.isSome(model.unopened)
        ? [Head.title(reads.i18n.text("unavailable.title"))]
        : [],
    init: () => ({
      isAtAssistant: false,
      isSettingUp: false,
      unopened: Option.none(),
    }),
    subscriptions: ({ queries }) => [
      queries.isSetUp.pipe(AsyncResult.value, Option.isSome) && prepareNextPage,
    ],
    update: {
      AdmittedUser: (state) => {
        const next = state.emit(SignInEvents.AdmittedUser());

        return state.queries.isSetUp.pipe(
          AsyncResult.value,
          Option.contains(false)
        )
          ? next.evolve({ isSettingUp: true }).run(RememberSetUp.make())
          : next;
      },
      FinishedOpening: (state) => state.emit(SignInEvents.FinishedOpening()),
      PressedRetry: (state) => state.run(RetrySignIn.make()),
      ReturnedToAssistant: (state, { href }) => {
        const next = state.run(Router.Load.make({ href }).pipe(Command.asNoop));

        return opensAnApp(href)
          ? next.evolve({ isAtAssistant: true }).run(focusNotice)
          : next.run(WaitForLoad.make({ href }));
      },
      StayedHere: (state, { href }) =>
        state.evolve({ unopened: Option.some(href) }),
    },
    view: (html, { isAtAssistant, isSettingUp, unopened }) => {
      const { isSetUp } = html.queries;

      if (isAtAssistant) {
        return RequestNotice(html, {
          i18n: html.reads.i18n,
          outcome: "allowed",
        });
      }

      if (Option.isSome(unopened)) {
        return UnopenedPage(html, {
          href: unopened.value,
          i18n: html.reads.i18n,
        });
      }

      const page = AsyncResult.value(isSetUp).pipe(
        Option.map((isDone) => (isDone && !isSettingUp ? "sign-in" : "setup")),
        Option.map((purpose) =>
          CredentialsPage(html, {
            key: purpose,
            onEmit: {
              AdmittedUser: () => Message.AdmittedUser(),
              FinishedOpening: () => Message.FinishedOpening(),
              LostLink: Fn.constUndefined,
              ReturnedToAssistant: ({ href }) =>
                Message.ReturnedToAssistant({ href }),
              SavedPassword: Fn.constUndefined,
            },
            props: {
              notice: html.props.notice,
              purpose,
            },
          })
        ),
        Option.getOrUndefined
      );

      return AtRightAddress(html, {
        slots: {
          page: PageState(html, {
            onEmit: { Retried: () => Message.PressedRetry() },
            props: { size: "full", status: loadStatus(isSetUp) },
            slots: { page },
          }),
        },
      });
    },
  })
  .pipe(
    Component.provide([
      IsSetUp.layer.pipe(Layer.provide(LouverClient.layer)),
      RememberSetUp.layer,
    ])
  );
