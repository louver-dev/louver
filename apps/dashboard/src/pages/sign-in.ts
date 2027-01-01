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

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import {
  loadAgain,
  loadStatus,
} from "#dashboard/components/page-state/load.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import { NoticeSchema } from "#dashboard/domain/session/notice.ts";
import { forgetOldDrafts } from "#dashboard/flag-config/drafts/stored/browser-drafts.ts";
import {
  AskedPage,
  AskedSchema,
  askedTitle,
} from "#dashboard/session/credentials/asked-page.ts";
import { CredentialsPage } from "#dashboard/session/credentials/credentials-page.ts";
import { prepareNextPage } from "#dashboard/session/credentials/prepare-next-page.ts";
import { UnopenedPage } from "#dashboard/session/credentials/unopened-page.ts";
import { IsSetUp } from "#dashboard/session/queries/is-set-up.ts";
import { RememberSetUp } from "#dashboard/session/queries/remember-set-up.ts";
import { AtRightAddress } from "#dashboard/session/right-address.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Message = UiSchema.TaggedEnum({
  AdmittedUser: {},
  AskedForLink: AskedSchema.fields,
  FinishedOpening: {},
  PressedBack: {},
  PressedRetry: {},
  ReturnedToAssistant: { href: Schema.String },
  StayedHere: { href: Schema.String },
});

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
    asked: Schema.Option(AskedSchema),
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
        : Option.match(model.asked, {
            onNone: () => [],
            onSome: (asked) => [Head.title(askedTitle(reads.i18n, asked))],
          }),
    init: () => ({
      asked: Option.none(),
      isSettingUp: false,
      unopened: Option.none(),
    }),
    subscriptions: ({ queries }) => [
      forgetOldDrafts,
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
      AskedForLink: (state, asked) =>
        state.evolve({ asked: Option.some(asked) }),
      FinishedOpening: (state) => state.emit(SignInEvents.FinishedOpening()),
      PressedBack: (state) => state.evolve({ asked: Option.none() }),
      PressedRetry: (state) => state.run(RetrySignIn.make()),
      ReturnedToAssistant: (state, { href }) =>
        state.run(
          Router.Load.make({ href }).pipe(Command.asNoop),
          WaitForLoad.make({ href })
        ),
      StayedHere: (state, { href }) =>
        state.evolve({ unopened: Option.some(href) }),
    },
    view: (html, { asked, isSettingUp, unopened }) => {
      const { isSetUp } = html.queries;

      if (Option.isSome(unopened)) {
        return UnopenedPage(html, {
          href: unopened.value,
          i18n: html.reads.i18n,
        });
      }

      if (Option.isSome(asked)) {
        return AskedPage(html, {
          asked: asked.value,
          i18n: html.reads.i18n,
          onBack: Message.PressedBack(),
        });
      }

      const page = AsyncResult.value(isSetUp).pipe(
        Option.map((isDone) => (isDone && !isSettingUp ? "sign-in" : "setup")),
        Option.map((purpose) =>
          CredentialsPage(html, {
            key: purpose,
            onEmit: {
              AdmittedUser: () => Message.AdmittedUser(),
              AskedForLink: (link) => Message.AskedForLink(link),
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
