import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Query from "effect/ui/Query";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "../api/services/louver-client.ts";
import { Entrance } from "../components/entrance/entrance.ts";
import { Unavailable } from "../components/placeholder/unavailable.ts";
import { Texts } from "../i18n.ts";
import { CredentialsPage } from "../session/credentials/credentials-page.ts";
import { IsSetUp } from "../session/queries/is-set-up.ts";

const Message = UiSchema.TaggedEnum({
  Admitted: {},
  Opened: {},
  PressedRetry: {},
});

const Retry = Command.make("Retry", {}, () =>
  Query.invalidate(IsSetUp).pipe(Effect.as(Component.noop))
);

const SignInEvents = UiSchema.TaggedEnum({ Admitted: {}, Opened: {} });

/** Signs in, or creates the first user of a new installation. `Admitted` says that the user is signed in: show the next page under this one. `Opened` says that this page is out of sight. */
export const SignInPage = Html.component({
  events: SignInEvents,
  message: Message,
  model: Schema.Struct({}),
  name: "SignInPage",
  props: Schema.Struct({ isPasswordSaved: Schema.Boolean }),
  queries: { isSetUp: { args: () => ({}), query: IsSetUp } },
  reads: { i18n: Texts },
})
  .make({
    init: () => ({}),
    update: {
      Admitted: (state) => state.emit(SignInEvents.Admitted()),
      Opened: (state) => state.emit(SignInEvents.Opened()),
      PressedRetry: (state) => state.run(Retry.make()),
    },
    view: (html) => {
      const { isSetUp } = html.queries;
      const { i18n } = html.reads;

      return AsyncResult.value(isSetUp).pipe(
        Option.match({
          onNone: () =>
            Entrance(html, {
              children: [
                AsyncResult.isFailure(isSetUp) &&
                  Unavailable(html, { i18n, onRetry: Message.PressedRetry() }),
              ],
              stage: "closed",
            }),
          onSome: (isDone) =>
            CredentialsPage(html, {
              key: isDone ? "sign-in" : "setup",
              onEmit: {
                Admitted: () => Message.Admitted(),
                LostLink: Fn.constUndefined,
                Opened: () => Message.Opened(),
                SavedPassword: Fn.constUndefined,
              },
              props: {
                isPasswordSaved: html.props.isPasswordSaved,
                purpose: isDone ? "sign-in" : "setup",
              },
            }),
        })
      );
    },
  })
  .pipe(
    Component.provide(IsSetUp.layer.pipe(Layer.provide(LouverClient.layer)))
  );
