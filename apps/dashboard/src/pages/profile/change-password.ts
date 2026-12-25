import { passwordLength } from "@louver/contracts/user/credentials";
import { UserSchema } from "@louver/contracts/user/user";
import { Button } from "@louver/ui/button";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import { PasswordField } from "@louver/ui/field";
import { Form, focusInvalid } from "@louver/ui/form";
import * as Arr from "effect/Array";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "../../api/services/louver-client.ts";
import { ListAccessTokens } from "../../assistants/queries/list-access-tokens.ts";
import { ListAssistants } from "../../assistants/queries/list-assistants.ts";
import { FormEnd } from "../../components/form-end.ts";
import { Texts } from "../../i18n.ts";
import { PasswordFieldSchema, PasswordForm } from "./password-form.ts";
import type { PasswordsSchema } from "./run-change-password.ts";
import { OutcomeSchema, RunChangePassword } from "./run-change-password.ts";

const Message = UiSchema.TaggedEnum({
  Answered: { outcome: OutcomeSchema },
  Changed: {
    field: PasswordFieldSchema,
    password: Schema.Redacted(Schema.String),
  },
  Confirmed: {},
  Submitted: {},
  ToggledField: { field: PasswordFieldSchema, isShown: Schema.Boolean },
  ToggledQuestion: { isOpen: Schema.Boolean },
});

const FormElement = Html.ref("ChangePasswordForm", "form");

const start = () => ({
  form: PasswordForm.empty(),
  isQuestionOpen: false,
  outcome: "none" as const,
  shown: { current: false, next: false },
});

const change = (passwords: typeof PasswordsSchema.Type) =>
  RunChangePassword.make(passwords).pipe(
    Command.map((outcome) => Message.Answered({ outcome }))
  );

const lossOf = (lists: {
  readonly assistants: AsyncResult.AsyncResult<readonly unknown[], unknown>;
  readonly tokens: AsyncResult.AsyncResult<readonly unknown[], unknown>;
}) =>
  Option.all({
    assistants: AsyncResult.value(lists.assistants),
    tokens: AsyncResult.value(lists.tokens),
  }).pipe(Option.map(Record.map(Arr.length)));

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({
    form: PasswordForm.State,
    isQuestionOpen: Schema.Boolean,
    outcome: Schema.Literals(["changed", "none", "unavailable"]),
    shown: Schema.Struct({ current: Schema.Boolean, next: Schema.Boolean }),
  }),
  name: "ChangePassword",
  props: Schema.Struct({ user: UserSchema }),
  queries: {
    assistants: { args: () => ({}), query: ListAssistants },
    tokens: { args: () => ({}), query: ListAccessTokens },
  },
  reads: { i18n: Texts },
  restore: false,
});

const field = Definition.fragment(
  (
    html,
    options: {
      readonly name: typeof PasswordFieldSchema.Type;
      readonly form: typeof PasswordForm.State.Type;
      readonly isShown: boolean;
    }
  ) => {
    const { form, isShown, name } = options;
    const { i18n } = html.reads;
    const isNew = name === "next";

    return PasswordField(html, {
      isShown,
      element: html.input.attrs({
        autocomplete: `${isNew ? "new" : "current"}-password`,
        maxlength: `${passwordLength.maximum}`,
      }),
      error: PasswordForm.problem(i18n, form, name),
      hideLabel: i18n.text("password.hide"),
      hint: isNew
        ? i18n.text("password.newHint", { length: `${passwordLength.minimum}` })
        : undefined,
      key: name,
      label: i18n.text(isNew ? "password.new" : "changePassword.current"),
      onShow: (isNextShown) =>
        Message.ToggledField({ field: name, isShown: isNextShown }),
      onUpdate: (password) => Message.Changed({ field: name, password }),
      showLabel: i18n.text("password.show"),
      value: form.values[name],
    });
  }
);

const question = Definition.fragment((html, isOpen: boolean) => {
  const { i18n } = html.reads;

  const loss = Option.match(lossOf(html.queries), {
    onNone: () => i18n.text("changePassword.everything"),
    onSome: ({ assistants, tokens }) =>
      Arr.join(
        [
          ...(assistants > 0
            ? [i18n.text("changePassword.assistants", { count: assistants })]
            : []),
          ...(tokens > 0
            ? [i18n.text("changePassword.tokens", { count: tokens })]
            : []),
        ],
        " "
      ),
  });

  return Dialog(html, {
    isOpen,
    children: (close) => [
      DialogActions(html).children(
        Button(html, { element: close }).children(i18n.text("question.cancel")),
        Button(html, {
          isDanger: true,
          onPress: Message.Confirmed(),
        }).children(i18n.text("changePassword.submit"))
      ),
    ],
    description: loss,
    isQuestion: true,
    onToggle: (isNextOpen) => Message.ToggledQuestion({ isOpen: isNextOpen }),
    title: i18n.text("changePassword.question"),
  });
});

const ChangePasswordNoDeps = Definition.make({
  init: start,
  update: {
    Answered: (state, { outcome }) => {
      if (outcome === "changed") {
        return { ...start(), outcome };
      }

      return outcome === "unavailable"
        ? state.evolve({ outcome })
        : state
            .evolve({ form: PasswordForm.refuse(outcome) })
            .run(focusInvalid(FormElement));
    },
    Changed: (state, { field: changed, password }) =>
      state.evolve({
        form: PasswordForm.change(changed, password),
        outcome: "none",
      }),
    Confirmed: (state) =>
      state.evolve({ isQuestionOpen: false }).run(
        ...Option.match(PasswordForm.passwords(state.model.form), {
          onNone: () => [],
          onSome: (passwords) => [change(passwords)],
        })
      ),
    Submitted: (state) => {
      const form = PasswordForm.submit(state.model.form);
      const next = state.evolve({ form: () => form, outcome: "none" });

      return Option.match(PasswordForm.passwords(form), {
        onNone: () => next,
        onSome: (passwords) =>
          Option.exists(
            lossOf(state.queries),
            ({ assistants, tokens }) => assistants + tokens === 0
          )
            ? next.run(change(passwords))
            : next.evolve({ isQuestionOpen: true }),
      });
    },
    ToggledField: (state, { field: toggled, isShown }) =>
      state.evolve({ shown: Struct.evolve({ [toggled]: () => isShown }) }),
    ToggledQuestion: (state, { isOpen }) =>
      state.evolve({ isQuestionOpen: isOpen }),
  },
  view: (html, { form, isQuestionOpen, outcome, shown }) => {
    const { i18n } = html.reads;

    return html.div.children(
      Form(html, {
        children: [
          html.input
            .attrs({
              "aria-hidden": "true",
              autocomplete: "username",
              readonly: "",
              tabindex: "-1",
              type: "text",
            })
            .class("sr-only")
            .prop("value", html.props.user.email),
          field(html, { form, name: "current", isShown: shown.current }),
          field(html, { form, name: "next", isShown: shown.next }),
          FormEnd(html, {
            error:
              outcome === "unavailable"
                ? i18n.text("form.unavailable")
                : undefined,
            isBusy: html.isRunning(RunChangePassword),
            submit: i18n.text("changePassword.submit"),
            success:
              outcome === "changed"
                ? i18n.text("changePassword.changed")
                : undefined,
          }),
        ],
        element: html.form
          .ref(FormElement)
          .attrs({ "aria-labelledby": "profile-password", novalidate: "" })
          .class("grid gap-4"),
        onSubmit: Message.Submitted(),
      }),
      question(html, isQuestionOpen)
    );
  },
});

/** The form that changes the password. If the user has assistants or tokens, it first says how many of them the change ends. */
export const ChangePassword = ChangePasswordNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(ListAccessTokens.layer, ListAssistants.layer).pipe(
      Layer.provide(LouverClient.layer),
      Layer.merge(RunChangePassword.layer)
    )
  )
);
