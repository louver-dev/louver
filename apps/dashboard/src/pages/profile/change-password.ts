import { passwordLength } from "@louver/contracts/user/credentials";
import { UserSchema } from "@louver/contracts/user/user";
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

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { FormEnd } from "#dashboard/components/form/form-end.ts";
import { Username } from "#dashboard/components/form/username.ts";
import { Question } from "#dashboard/components/question.ts";
import type { AccessKindSchema } from "#dashboard/projects/queries/project/list-access.ts";
import { ListAccess } from "#dashboard/projects/queries/project/list-access.ts";
import { profileTexts } from "#dashboard/texts/areas/profile/profile-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { PasswordFieldSchema, PasswordForm } from "./password-form.ts";
import type { PasswordsSchema } from "./run-change-password.ts";
import { OutcomeSchema, RunChangePassword } from "./run-change-password.ts";

const Message = UiSchema.TaggedEnum({
  ChangedField: {
    field: PasswordFieldSchema,
    password: Schema.Redacted(Schema.String),
  },
  CompletedRunChangePassword: { outcome: OutcomeSchema },
  ConfirmedChange: {},
  SubmittedForm: {},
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
    Command.map((outcome) => Message.CompletedRunChangePassword({ outcome }))
  );

const countOf = (kind: typeof AccessKindSchema.Type) => ({
  args: () => ({ question: { kind, query: "" }, rows: 1 }),
  query: ListAccess,
});

type Counted = AsyncResult.AsyncResult<{ readonly total: number }, unknown>;

const lossOf = (lists: {
  readonly assistants: Counted;
  readonly tokens: Counted;
}) =>
  Option.all({
    assistants: AsyncResult.value(lists.assistants),
    tokens: AsyncResult.value(lists.tokens),
  }).pipe(Option.map(Record.map(({ total }) => total)));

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
  queries: { assistants: countOf("assistants"), tokens: countOf("tokens") },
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
      label: isNew
        ? i18n.text("password.new")
        : profileTexts(i18n).text("changePassword.current"),
      onShow: (isNextShown) =>
        Message.ToggledField({ field: name, isShown: isNextShown }),
      onUpdate: (password) => Message.ChangedField({ field: name, password }),
      showLabel: i18n.text("password.show"),
      value: form.values[name],
    });
  }
);

const question = Definition.fragment((html, isOpen: boolean) => {
  const { i18n } = html.reads;
  const texts = profileTexts(i18n);

  const loss = Option.match(lossOf(html.queries), {
    onNone: () => texts.text("changePassword.everything"),
    onSome: ({ assistants, tokens }) =>
      Arr.join(
        [
          ...(assistants > 0
            ? [texts.text("changePassword.assistants", { count: assistants })]
            : []),
          ...(tokens > 0
            ? [texts.text("changePassword.tokens", { count: tokens })]
            : []),
        ],
        " "
      ),
  });

  return Question(html, {
    i18n,
    isOpen,
    confirm: texts.text("changePassword.submit"),
    onConfirm: Message.ConfirmedChange(),
    onToggle: (isNextOpen) => Message.ToggledQuestion({ isOpen: isNextOpen }),
    text: loss,
    title: texts.text("changePassword.question"),
  });
});

const ChangePasswordNoDeps = Definition.make({
  init: start,
  update: {
    ChangedField: (state, { field: changed, password }) =>
      state.evolve({
        form: PasswordForm.change(changed, password),
        outcome: "none",
      }),
    CompletedRunChangePassword: (state, { outcome }) => {
      if (outcome === "changed") {
        return { ...start(), outcome };
      }

      return outcome === "unavailable"
        ? state.evolve({ outcome })
        : state
            .evolve({ form: PasswordForm.refuse(outcome) })
            .run(focusInvalid(FormElement));
    },
    ConfirmedChange: (state) =>
      state.evolve({ isQuestionOpen: false }).run(
        ...Option.match(PasswordForm.passwords(state.model.form), {
          onNone: () => [],
          onSome: (passwords) => [change(passwords)],
        })
      ),
    SubmittedForm: (state) => {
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
    const texts = profileTexts(i18n);

    return html.div.children(
      Form(html, {
        children: [
          Username(html, html.props.user.email),
          field(html, { form, name: "current", isShown: shown.current }),
          field(html, { form, name: "next", isShown: shown.next }),
          FormEnd(html, {
            i18n,
            error:
              outcome === "unavailable"
                ? i18n.text("form.unanswered")
                : undefined,
            isBusy: html.isRunning(RunChangePassword),
            submit: texts.text("changePassword.submit"),
            success:
              outcome === "changed"
                ? texts.text("changePassword.changed")
                : undefined,
          }),
        ],
        element: html.form
          .ref(FormElement)
          .attrs({ "aria-labelledby": "profile-password", novalidate: "" })
          .class("grid gap-4"),
        onSubmit: Message.SubmittedForm(),
      }),
      question(html, isQuestionOpen)
    );
  },
});

/** The form that changes the password. If the user has assistants or tokens, it first says how many of them the change ends. */
export const ChangePassword = ChangePasswordNoDeps.pipe(
  Component.provide(
    Layer.merge(
      ListAccess.layer.pipe(Layer.provide(LouverClient.layer)),
      RunChangePassword.layer
    )
  )
);
