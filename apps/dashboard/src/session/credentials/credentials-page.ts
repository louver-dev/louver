import { Button } from "@louver/ui/button";
import { Form, focusInvalid } from "@louver/ui/form";
import * as Arr from "effect/Array";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "../../api/services/louver-client.ts";
import { Entrance, StageSchema } from "../../components/entrance/entrance.ts";
import { NoticeSchema } from "../../domain/session/notice.ts";
import { Texts } from "../../texts/i18n.ts";
import type { Translator } from "../../texts/i18n.ts";
import { Session } from "../services/session.ts";
import { CredentialsField } from "./credentials-field.ts";
import { PurposeSchema, fieldsOf } from "./fields.ts";
import { CredentialsForm } from "./form.ts";
import { CredentialsMessage } from "./messages.ts";
import { SubmitCredentials } from "./submit-credentials.ts";

const Frame = Html.ref("Entrance", "div");
const FormElement = Html.ref("CredentialsForm", "form");

const CredentialsEvents = UiSchema.TaggedEnum({
  Admitted: {},
  LostLink: {},
  Opened: {},
  Returned: { href: Schema.String },
  SavedPassword: {},
});

const WaitSchema = Schema.Struct({
  left: Schema.Natural,
  total: Schema.Natural,
});

const Definition = Html.component({
  events: CredentialsEvents,
  message: CredentialsMessage,
  model: Schema.Struct({
    form: CredentialsForm.State,
    isShown: Schema.Boolean,
    quarters: Schema.Int,
    stage: StageSchema,
    wait: WaitSchema,
  }),
  name: "CredentialsPage",
  props: Schema.Struct({
    notice: Schema.optional(NoticeSchema),
    purpose: PurposeSchema,
  }),
  reads: { i18n: Texts },
});

const noWait = { left: 0, total: 0 };

const submit = Definition.update("Submitted", (state) => {
  const { form, stage, wait } = state.model;
  const isBusy = stage === "checking" || stage === "open" || wait.left > 0;
  const submitted = CredentialsForm.submit(form);

  return CredentialsForm.validate(submitted).value.pipe(
    Option.filter(() => !isBusy),
    Option.match({
      onNone: () => state.evolve({ form: () => submitted }),
      onSome: (credentials) =>
        state
          .evolve({ form: () => submitted, stage: "checking" })
          .run(SubmitCredentials.make({ credentials })),
    })
  );
});

const succeed = Definition.update("Succeeded", (state, { href }) => {
  if (state.props.purpose === "password") {
    return state.emit(CredentialsEvents.SavedPassword());
  }

  return Option.match(href, {
    onNone: () =>
      state
        .evolve({ stage: "open" })
        .emit(CredentialsEvents.Admitted())
        .run(
          HtmlCommand.waitForAnimations(Frame, () =>
            CredentialsMessage.Opened()
          )
        ),
    onSome: (address) =>
      state.emit(CredentialsEvents.Returned({ href: address })),
  });
});

const texts = (i18n: Translator) => ({
  password: {
    submit: i18n.text("setPassword.submit"),
    title: i18n.text("setPassword.title"),
  },
  setup: {
    submit: i18n.text("setup.submit"),
    title: i18n.text("setup.title"),
  },
  "sign-in": {
    submit: i18n.text("signIn.submit"),
    title: i18n.text("signIn.title"),
  },
});

const leave = Definition.update("LeftField", (state, { field }) => {
  const { form } = state.model;

  return state.evolve({
    form: CredentialsForm.leave(form, field),
    quarters: CredentialsForm.readyQuarters(form),
  });
});

const countDown = Definition.update("Waited", (state) => {
  const { left, total } = state.model.wait;

  return state.evolve({
    form: (form) => (left > 1 ? form : CredentialsForm.removeProblem(form)),
    wait: { left: left - 1, total },
  });
});

const stageAfterEdit = (stage: typeof StageSchema.Type) =>
  stage === "closed" ? "rest" : stage;

type Wait = typeof WaitSchema.Type;

const labelOf = (
  i18n: Translator,
  options: {
    readonly stage: typeof StageSchema.Type;
    readonly text: string;
    readonly wait: Wait;
  }
) => {
  const { stage, text, wait } = options;

  if (wait.left > 0) {
    return i18n.text("signIn.wait", { count: wait.left });
  }

  return stage === "checking" ? i18n.text("form.working") : text;
};

const announcementOf = (
  i18n: Translator,
  { left, total }: Wait,
  stage: typeof StageSchema.Type
) => {
  if (left > 0) {
    return i18n.text("form.tooManyAttempts");
  }

  return {
    checking: i18n.text("form.working"),
    closed: "",
    open: "",
    rest: total > 0 ? i18n.text("form.waitIsOver") : "",
  }[stage];
};

const noticeId = "sign-in-notice";

const view = Definition.view((html, model) => {
  const { form, isShown, quarters, wait } = model;
  const { i18n } = html.reads;
  const { notice, purpose } = html.props;
  const { submit: submitText, title } = texts(i18n)[purpose];

  const isWaiting = wait.left > 0;
  const stage = isWaiting ? "closed" : model.stage;

  return Entrance(html, {
    children: [
      html.h1.class("text-4xl font-bold tracking-[-0.03em]").children(title),
      purpose === "setup" &&
        html.p.class("mt-3.5 text-soft").children(i18n.text("setup.lead")),
      notice !== undefined &&
        html.p
          .attrs({ id: noticeId, role: "status" })
          .class("mt-3.5 text-soft")
          .children(
            {
              "account-removed": i18n.text("signIn.accountRemoved"),
              "password-saved": i18n.text("signIn.passwordSaved"),
              "session-over": i18n.text("signIn.sessionOver"),
            }[notice]
          ),
      Form(html, {
        children: [
          ...Arr.map(fieldsOf[purpose], (field, index) =>
            CredentialsField(html, {
              field,
              form,
              i18n,
              describedBy:
                index === 0 && notice !== undefined ? noticeId : undefined,
              isFirst: index === 0,
              isPasswordShown: isShown,
            })
          ),
          Button(html, {
            busy: isWaiting || stage === "checking",
            size: "large",
            type: "submit",
            variant: "primary",
          })
            .class("mt-1 w-full tabular-nums")
            .children(labelOf(i18n, { stage, wait, text: submitText })),
        ],
        element: html.form
          .ref(FormElement)
          .attr("novalidate", "")
          .class("mt-8 flex flex-col"),
        onSubmit: CredentialsMessage.Submitted(),
      }),
      purpose === "sign-in" &&
        html.p.class("mt-6 text-soft").children(i18n.text("signIn.forgotten")),
      html.p
        .attr("role", "status")
        .class("sr-only")
        .children(announcementOf(i18n, wait, stage)),
    ],
    element: Frame,
    lit: isWaiting ? 1 - wait.left / wait.total : 0,
    quarters,
    stage,
  });
});

const CredentialsPageNoDeps = Definition.make({
  head: ({ model, props, reads }) =>
    model.stage === "open"
      ? []
      : [Head.title(texts(reads.i18n)[props.purpose].title)],
  init: ({ props }) => ({
    form: CredentialsForm.blank(props.purpose),
    isShown: false,
    quarters: 0,
    stage: "rest",
    wait: noWait,
  }),
  subscriptions: ({ model }) => [
    model.wait.left > 0 &&
      Subscription.make(
        "Countdown",
        Stream.tick("1 second").pipe(
          Stream.drop(1),
          Stream.map(() => CredentialsMessage.Waited())
        )
      ),
  ],
  update: {
    ChangedCode: (state, { code }) =>
      state.evolve({
        form: CredentialsForm.change("code", code),
        stage: stageAfterEdit,
      }),
    ChangedPassword: (state, { password }) =>
      state.evolve({
        form: CredentialsForm.change("password", password),
        stage: stageAfterEdit,
      }),
    ChangedText: (state, { field, value }) =>
      state.evolve({
        form: CredentialsForm.change(field, value),
        stage: stageAfterEdit,
      }),
    Failed: (state, { problem }) =>
      state
        .evolve({ form: CredentialsForm.reject(problem), stage: "closed" })
        .run(focusInvalid(FormElement)),
    LeftField: leave,
    LostLink: (state) => state.emit(CredentialsEvents.LostLink()),
    Opened: (state) => state.emit(CredentialsEvents.Opened()),
    RequestedWait: (state, { seconds }) =>
      state.evolve({
        form: CredentialsForm.reject("tooManyAttempts"),
        stage: "rest",
        wait: { left: seconds, total: seconds },
      }),
    Submitted: submit,
    Succeeded: succeed,
    ToggledPassword: (state, { isShown }) => state.evolve({ isShown }),
    Waited: countDown,
  },
  view,
});

/**
 * The page for people who are not in Louver yet, with the form that lets them in. It waits when
 * the server refuses more attempts, and it opens when the server lets the user in.
 *
 * `Admitted` says that the user is signed in: show the next page under this one. `Opened` says that
 * this page is out of sight, and `LostLink` that the token of the link does not work any more.
 * `Returned` says that the user signed in for an assistant, which waits at the address `href`.
 */
export const CredentialsPage = CredentialsPageNoDeps.pipe(
  Component.provide(
    SubmitCredentials.layer.pipe(
      Layer.provide([LouverClient.layer, Session.layer])
    )
  )
);
