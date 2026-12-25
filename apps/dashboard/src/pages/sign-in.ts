import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "../api/services/louver-client.ts";
import { loadAgain, loadStatus } from "../components/page-state/load.ts";
import { PageState } from "../components/page-state/page-state.ts";
import { NoticeSchema } from "../domain/session/notice.ts";
import { CredentialsPage } from "../session/credentials/credentials-page.ts";
import { IsSetUp } from "../session/queries/is-set-up.ts";

const Message = UiSchema.TaggedEnum({
  Admitted: {},
  Opened: {},
  Retried: {},
});

const Retry = loadAgain(IsSetUp);

const SignInEvents = UiSchema.TaggedEnum({ Admitted: {}, Opened: {} });

/** Signs in, or creates the first user of a new installation. `Admitted` says that the user is signed in: show the next page under this one. `Opened` says that this page is out of sight. */
export const SignInPage = Html.component({
  events: SignInEvents,
  message: Message,
  model: Schema.Struct({}),
  name: "SignInPage",
  props: Schema.Struct({ notice: Schema.optional(NoticeSchema) }),
  queries: { isSetUp: { args: () => ({}), query: IsSetUp } },
})
  .make({
    init: () => ({}),
    update: {
      Admitted: (state) => state.emit(SignInEvents.Admitted()),
      Opened: (state) => state.emit(SignInEvents.Opened()),
      Retried: (state) => state.run(Retry.make()),
    },
    view: (html) => {
      const { isSetUp } = html.queries;

      const page = AsyncResult.value(isSetUp).pipe(
        Option.map((isDone) =>
          CredentialsPage(html, {
            key: isDone ? "sign-in" : "setup",
            onEmit: {
              Admitted: () => Message.Admitted(),
              LostLink: Fn.constUndefined,
              Opened: () => Message.Opened(),
              SavedPassword: Fn.constUndefined,
            },
            props: {
              notice: html.props.notice,
              purpose: isDone ? "sign-in" : "setup",
            },
          })
        ),
        Option.getOrUndefined
      );

      return PageState(html, {
        onEmit: { Retried: () => Message.Retried() },
        props: { size: "full", status: loadStatus(isSetUp) },
        slots: { page },
      });
    },
  })
  .pipe(
    Component.provide(IsSetUp.layer.pipe(Layer.provide(LouverClient.layer)))
  );
