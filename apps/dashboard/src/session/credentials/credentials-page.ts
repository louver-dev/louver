import { Button } from "@louver/ui/button";
import { Form, focusInvalid } from "@louver/ui/form";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "../../api/services/louver-client.ts";
import { Entrance, StageSchema } from "../../components/entrance/entrance.ts";
import { FocusNext } from "../../components/page/focus-next.ts";
import { NoticeSchema } from "../../domain/session/notice.ts";
import { Texts } from "../../texts/i18n.ts";
import { Session } from "../services/session.ts";
import { CredentialsFields, FirstField } from "./credentials-fields.ts";
import { PurposeSchema } from "./fields.ts";
import { CredentialsForm } from "./form.ts";
import { CredentialsMessage } from "./messages.ts";
import { OtherWays } from "./other-ways.ts";
import { stepTexts } from "./step-texts.ts";
import { SubmitCredentials, WaitForLoad } from "./submit-credentials.ts";
import {
  WaitSchema,
  attemptNews,
  everySecond,
  noWait,
  submitLabel,
} from "./wait.ts";

const Frame = Html.ref("Entrance", "div");
const FormElement = Html.ref("CredentialsForm", "form");

const CredentialsEvents = UiSchema.TaggedEnum({
  AdmittedUser: {},
  FinishedOpening: {},
  LostLink: {},
  ReturnedToAssistant: { href: Schema.String },
  SavedPassword: {},
});

const Definition = Html.component({
  events: CredentialsEvents,
  message: CredentialsMessage,
  model: Schema.Struct({
    form: CredentialsForm.State,
    isShown: Schema.Boolean,
    nextAddress: Schema.Option(Schema.String),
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
  restore: ({ form, wait }) => ({
    form: CredentialsForm.toStep(form.values.step)(form),
    isShown: false,
    nextAddress: Option.none(),
    quarters: 0,
    stage: "rest" as const,
    wait,
  }),
});

const isSent = (stage: typeof StageSchema.Type) =>
  stage === "checking" || stage === "open";

const succeed = Definition.update(
  "SucceededSubmitCredentials",
  (state, { href }) => {
    if (state.props.purpose === "password") {
      return state.emit(CredentialsEvents.SavedPassword());
    }

    return Option.match(href, {
      onNone: () =>
        state
          .evolve({ stage: "open" })
          .emit(CredentialsEvents.AdmittedUser())
          .run(
            HtmlCommand.waitForAnimations(Frame, () =>
              CredentialsMessage.FinishedOpening()
            )
          ),
      onSome: (address) =>
        state
          .evolve({ nextAddress: href, stage: "checking" })
          .emit(CredentialsEvents.ReturnedToAssistant({ href: address }))
          .run(WaitForLoad.make()),
    });
  }
);

const submit = Definition.update("SubmittedForm", (state) => {
  const { form, nextAddress, stage, wait } = state.model;
  const isBusy = isSent(stage) || wait.left > 0;

  if (!isBusy && Option.isSome(nextAddress)) {
    return succeed(
      state,
      CredentialsMessage.SucceededSubmitCredentials({ href: nextAddress })
    );
  }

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

const goTo = Definition.update("WentToStep", (state, { step }) =>
  state
    .evolve({
      form: CredentialsForm.toStep(step),
      isShown: false,
      nextAddress: Option.none(),
      quarters: 0,
      stage: "rest",
    })
    .run(HtmlCommand.focus(FirstField, () => Component.noop))
);

const leave = Definition.update("LeftField", (state, { field }) => {
  const { form } = state.model;

  return state.evolve({
    form: CredentialsForm.leave(form, field),
    quarters: CredentialsForm.readyQuarters(form),
  });
});

const countDown = Definition.update("TickedCountdown", (state) => {
  const { left, total } = state.model.wait;

  return state.evolve({
    form: (form) => (left > 1 ? form : CredentialsForm.removeProblem(form)),
    wait: { left: left - 1, total },
  });
});

const stageAfterEdit = (stage: typeof StageSchema.Type) =>
  stage === "closed" ? "rest" : stage;

const leadId = "sign-in-lead";
const noticeId = "sign-in-notice";

const view = Definition.view((html, model) => {
  const { form, isShown, quarters, wait } = model;
  const { i18n } = html.reads;
  const { step } = form.values;
  const { lead, submit: submitText, title } = stepTexts(i18n, step);
  const notice = step === "sign-in" ? html.props.notice : undefined;

  const isWaiting = wait.left > 0;

  const describedBy = Option.firstSomeOf([
    Option.as(Option.fromUndefinedOr(notice), noticeId),
    Option.as(Option.fromUndefinedOr(lead), leadId),
  ]).pipe(Option.getOrUndefined);

  const stage = isWaiting ? "closed" : model.stage;

  return Entrance(html, {
    children: [
      html.h1.class("text-4xl font-bold tracking-tight").children(title),
      lead !== undefined &&
        html.p.id(leadId).class("mt-3.5 text-pretty text-soft").children(lead),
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
          ...CredentialsFields(html, {
            describedBy,
            form,
            i18n,
            isPasswordShown: isShown,
          }),
          Button(html, {
            busy: isWaiting || stage === "checking",
            size: "large",
            type: "submit",
            variant: "primary",
          })
            .class("mt-1 w-full tabular-nums")
            .children(submitLabel(i18n, { stage, wait, text: submitText })),
        ],
        element: html.form
          .ref(FormElement)
          .onMount(FocusNext())
          .attr("novalidate", "")
          .class("mt-8 flex flex-col"),
        onSubmit: CredentialsMessage.SubmittedForm(),
      }),
      ...OtherWays(html, {
        i18n,
        step,
        isBusy: isSent(stage),
      }),
      html.p
        .attr("role", "status")
        .class("sr-only")
        .children(attemptNews(i18n, wait, stage)),
    ],
    element: Frame,
    lit: isWaiting ? 1 - wait.left / wait.total : 0,
    quarters,
    stage,
  });
});

const CredentialsPageNoDeps = Definition.make({
  head: ({ model, reads }) =>
    model.stage === "open"
      ? []
      : [Head.title(stepTexts(reads.i18n, model.form.values.step).title)],
  init: ({ props }) => ({
    form: CredentialsForm.blank(props.purpose),
    isShown: false,
    nextAddress: Option.none(),
    quarters: 0,
    stage: "rest",
    wait: noWait,
  }),
  subscriptions: ({ model }) => [model.wait.left > 0 && everySecond],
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
        nextAddress: Option.none(),
        stage: stageAfterEdit,
      }),
    FailedSubmitCredentials: (state, { problem }) =>
      state
        .evolve({
          form: CredentialsForm.reject(problem),
          stage: "closed",
        })
        .run(focusInvalid(FormElement)),
    FinishedOpening: (state) => state.emit(CredentialsEvents.FinishedOpening()),
    LeftField: leave,
    LostLink: (state) => state.emit(CredentialsEvents.LostLink()),
    RequestedWait: (state, { seconds }) =>
      state.evolve({
        form: CredentialsForm.reject("tooManyAttempts"),
        stage: "rest",
        wait: { left: seconds, total: seconds },
      }),
    SubmittedForm: submit,
    SucceededSubmitCredentials: succeed,
    TickedCountdown: countDown,
    ToggledPassword: (state, { isShown }) => state.evolve({ isShown }),
    ToggledTrust: (state) =>
      state.evolve({
        form: CredentialsForm.change(
          "isTrusted",
          !state.model.form.values.isTrusted
        ),
      }),
    WentToStep: goTo,
  },
  view,
});

/**
 * The page for people who are not in Louver yet, with the form that lets them in. It waits when
 * the server refuses more attempts, and it opens when the server lets the user in.
 *
 * `AdmittedUser` says that the user is signed in: show the next page under this one. `FinishedOpening` says that
 * this page is out of sight, and `LostLink` that the token of the link does not work any more.
 * `ReturnedToAssistant` says that the user signed in, and that the browser has to load `href`, for example the
 * consent for an assistant. If this page still shows after ten seconds, the button of the form loads it again.
 */
export const CredentialsPage = CredentialsPageNoDeps.pipe(
  Component.provide(
    SubmitCredentials.layer.pipe(
      Layer.provide([LouverClient.layer, Session.layer])
    )
  )
);
