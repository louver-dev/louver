import { UserSchema } from "@louver/contracts/user/user";
import { Button } from "@louver/ui/button";
import { Dialog } from "@louver/ui/dialog";
import { PasswordField, TextField } from "@louver/ui/field";
import { focusInvalid } from "@louver/ui/form";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";

import { ShownOnce } from "#dashboard/components/copy/shown-once.ts";
import { DialogForm } from "#dashboard/components/form/dialog-form.ts";
import { Username } from "#dashboard/components/form/username.ts";
import { SecretSchema } from "#dashboard/domain/session/secret.ts";
import { SayUnsaved } from "#dashboard/session/take-back.ts";
import { profileTexts } from "#dashboard/texts/areas/profile/profile-texts.ts";
import { signInCodeTexts } from "#dashboard/texts/areas/sign-in-code/sign-in-code-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { AppKey } from "./app-key.ts";
import { ChangeTwoFactor, TwoFactorRequest } from "./change-two-factor.ts";
import { TwoFactorForm } from "./form.ts";
import { GoalSchema, TwoFactorMessage } from "./messages.ts";

const CodeField = Html.ref("TwoFactorCode", "input");
const FormElement = Html.ref("TwoFactorForm", "form");
const RenewButton = Html.ref("RenewBackupCodes", "button");
const SwitchButton = Html.ref("SwitchTwoFactor", "button");

const start = () => ({
  address: Option.none(),
  backupCodes: Option.none(),
  form: TwoFactorForm.start("password"),
  goal: "turnOn" as const,
  hasCodes: false,
  isOpen: false,
  isPasswordShown: false,
  isUnanswered: false,
});

const ModelSchema = Schema.Struct({
  address: Schema.Option(SecretSchema),
  backupCodes: Schema.Option(SecretSchema),
  form: TwoFactorForm.State,
  goal: GoalSchema,
  hasCodes: Schema.Boolean,
  isOpen: Schema.Boolean,
  isPasswordShown: Schema.Boolean,
  isUnanswered: Schema.Boolean,
});

const Definition = Html.component({
  message: TwoFactorMessage,
  model: ModelSchema,
  name: "TwoFactor",
  props: Schema.Struct({ user: UserSchema }),
  reads: { i18n: Texts },
  restore: false,
});

const submit = Definition.update("SubmittedForm", (state) => {
  const { backupCodes, goal } = state.model;
  const form = TwoFactorForm.submit(state.model.form);
  const next = state.evolve({ form: () => form, isUnanswered: false });

  return Option.match(TwoFactorForm.value(form), {
    onNone: () => next,
    onSome: ({ asked, code, password }) => {
      const withPassword = {
        renew: TwoFactorRequest.Renew,
        turnOff: TwoFactorRequest.TurnOff,
        turnOn: TwoFactorRequest.Start,
      }[goal];

      const request =
        asked === "password"
          ? withPassword({ password })
          : TwoFactorRequest.Confirm({
              backupCodes: Option.getOrElse(backupCodes, () =>
                Redacted.make("")
              ),
              code,
            });

      return next.run(ChangeTwoFactor.make({ request }));
    },
  });
});

const field = Definition.fragment((html, model: typeof ModelSchema.Type) => {
  const { form, isPasswordShown } = model;
  const { i18n } = html.reads;
  const error = TwoFactorForm.problem(i18n, form);

  return form.values.asked === "password"
    ? [
        Username(html, html.props.user.email),
        PasswordField(html, {
          error,
          element: html.input.attr("autocomplete", "current-password"),
          hideLabel: i18n.text("password.hide"),
          isShown: isPasswordShown,
          key: "password",
          label: profileTexts(i18n).text("changePassword.current"),
          onShow: (isShown) => TwoFactorMessage.ToggledPassword({ isShown }),
          onUpdate: (password) =>
            TwoFactorMessage.ChangedPassword({ password }),
          showLabel: i18n.text("password.show"),
          value: form.values.password,
        }),
      ]
    : [
        AppKey(html, { address: model.address, i18n }),
        TextField(html, {
          error,
          element: html.input.ref(CodeField).attrs({
            autocomplete: "one-time-code",
            inputmode: "numeric",
            spellcheck: "false",
          }),
          key: "code",
          label: signInCodeTexts(i18n).text("app"),
          onUpdate: (code) =>
            TwoFactorMessage.ChangedCode({ code: Redacted.make(code) }),
          value: Redacted.value(form.values.code),
        }),
      ];
});

const content = Definition.fragment(
  (
    html,
    model: typeof ModelSchema.Type,
    close: Parameters<typeof Button<typeof TwoFactorMessage.Type>>[1]["element"]
  ) => {
    const { backupCodes, form, goal, hasCodes, isUnanswered } = model;
    const { i18n } = html.reads;
    const texts = profileTexts(i18n);

    return hasCodes
      ? ShownOnce(html, {
          close,
          i18n,
          hint: texts.text("twoFactor.onlyNow"),
          id: "backup-codes",
          label: texts.text("twoFactor.codes"),
          secret: backupCodes,
        })
      : DialogForm(html, {
          close,
          i18n,
          children: field(html, model),
          formRef: FormElement,
          isBusy: html.isRunning(ChangeTwoFactor),
          isDanger: goal === "turnOff",
          onSubmit: TwoFactorMessage.SubmittedForm(),
          problem: isUnanswered ? i18n.text("form.unanswered") : undefined,
          submit:
            goal === "turnOn" && form.values.asked === "password"
              ? texts.text("twoFactor.next")
              : texts.text(`twoFactor.${goal}`),
        });
  }
);

const emptied = (form: typeof TwoFactorForm.State.Type) =>
  TwoFactorForm.start(form.values.asked);

const goBack = (goal: typeof GoalSchema.Type) =>
  HtmlCommand.focus(
    goal === "renew" ? RenewButton : SwitchButton,
    () => Component.noop
  );

const afterClose = ({ form, goal }: typeof ModelSchema.Type) =>
  goal === "turnOn" && form.values.asked === "password"
    ? []
    : [SayUnsaved.make()];

const TwoFactorNoDeps = Definition.make({
  init: start,
  update: {
    ChangedCode: (state, { code }) =>
      state.evolve({ form: TwoFactorForm.change("code", code) }),
    ChangedPassword: (state, { password }) =>
      state.evolve({ form: TwoFactorForm.change("password", password) }),
    Closed: (state) =>
      state
        .evolve({
          address: Option.none(),
          backupCodes: Option.none(),
          form: emptied,
          isOpen: false,
        })
        .run(goBack(state.model.goal)),
    FailedChangeTwoFactor: (state, { problem }) =>
      state.model.isOpen
        ? state
            .evolve({ form: TwoFactorForm.refuse(problem) })
            .run(focusInvalid(FormElement))
        : state.run(...afterClose(state.model)),
    GotBackupCodes: (state, { backupCodes }) =>
      state.evolve({
        address: Option.none(),
        backupCodes: Option.some(backupCodes),
        form: emptied,
        hasCodes: true,
        isOpen: true,
      }),
    LostAnswer: (state) =>
      state.model.isOpen
        ? state.evolve({ isUnanswered: true })
        : state.run(...afterClose(state.model)),
    Opened: (_state, { goal }) => ({ ...start(), goal, isOpen: true }),
    StartedSetup: (state, { address, backupCodes }) =>
      state.model.isOpen
        ? state
            .evolve({
              address: Option.some(address),
              backupCodes: Option.some(backupCodes),
              form: () => TwoFactorForm.start("code"),
            })
            .run(HtmlCommand.focus(CodeField, () => Component.noop))
        : state.model,
    SubmittedForm: submit,
    SucceededChangeTwoFactor: (state) =>
      state.model.isOpen
        ? state
            .evolve({ form: emptied, isOpen: false })
            .run(goBack(state.model.goal))
        : state.model,
    ToggledPassword: (state, { isShown }) =>
      state.evolve({ isPasswordShown: isShown }),
  },
  view: (html, model) => {
    const { goal, hasCodes, isOpen } = model;
    const { twoFactorEnabled } = html.props.user;
    const texts = profileTexts(html.reads.i18n);
    const isBusy = html.isRunning(ChangeTwoFactor);
    const isScanning = model.form.values.asked === "code";

    const step = isScanning ? "scan" : goal;

    return html.div.children(
      html.p
        .attr("role", "status")
        .children(
          texts.text(twoFactorEnabled ? "twoFactor.on" : "twoFactor.off")
        ),
      html.div.class("mt-3 flex flex-wrap gap-2").children(
        Button(html, {
          busy: isBusy,
          element: html.button.ref(SwitchButton),
          onPress: TwoFactorMessage.Opened({
            goal: twoFactorEnabled ? "turnOff" : "turnOn",
          }),
        }).children(
          texts.text(
            twoFactorEnabled ? "twoFactor.turnOff" : "twoFactor.turnOn"
          )
        ),
        twoFactorEnabled &&
          Button(html, {
            busy: isBusy,
            element: html.button.ref(RenewButton),
            onPress: TwoFactorMessage.Opened({ goal: "renew" }),
          }).children(texts.text("twoFactor.renew"))
      ),
      Dialog(html, {
        isOpen,
        children: (close) => [content(html, model, close)],
        description: hasCodes ? undefined : texts.text(`twoFactor.${step}Lead`),
        isLocked: hasCodes,
        onToggle: () => TwoFactorMessage.Closed(),
        title: texts.text(`twoFactor.${hasCodes ? "codes" : step}Title`),
      })
    );
  },
});

/**
 * Says whether the user needs a code from an authenticator app for a sign-in, and turns that on
 * and off. Its dialog asks for the password, shows the key for the app, takes the first code, and
 * then shows the backup codes once.
 */
export const TwoFactor = TwoFactorNoDeps.pipe(
  Component.provide(ChangeTwoFactor.layer)
);
