import { passwordLength } from "@louver/contracts/user/credentials";
import { PasswordField, TextField } from "@louver/ui/field";
import * as Redacted from "effect/Redacted";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "../../texts/i18n.ts";
import type { Field } from "./fields.ts";
import { CredentialsForm } from "./form.ts";
import type { Form } from "./form.ts";
import { CredentialsMessage } from "./messages.ts";

/** One field of the form, with its label and what is wrong with it. */
export const CredentialsField = (
  html: Html.H<typeof CredentialsMessage.Type>,
  options: {
    /** The id of a text that a screen reader has to read with the field. */
    readonly describedBy: string | undefined;
    readonly field: Field;
    readonly form: Form;
    readonly i18n: Translator;
    readonly isFirst: boolean;
    readonly isPasswordShown: boolean;
  }
) => {
  const { describedBy, field, form, i18n, isFirst, isPasswordShown } = options;
  const { values } = form;
  const kind = values.purpose === "sign-in" ? "current" : "new";

  const input = html.input
    .attrs({
      "aria-describedby": describedBy,
      autofocus: isFirst ? "" : undefined,
      required: "",
    })
    .on("blur", CredentialsMessage.LeftField({ field }));

  const shared = {
    error: CredentialsForm.problem(i18n, form, field),
    key: field,
    size: "large",
  } as const;

  const draw = {
    code: () =>
      TextField(html, {
        ...shared,
        element: input.attrs({
          autocapitalize: "none",
          autocomplete: "one-time-code",
          autocorrect: "off",
          spellcheck: "false",
        }),
        label: i18n.text("form.code"),
        onUpdate: (code) =>
          CredentialsMessage.ChangedCode({ code: Redacted.make(code) }),
        value: Redacted.value(values.code),
      }),
    email: () =>
      TextField(html, {
        ...shared,
        element: input.attrs({
          autocomplete: "username",
          spellcheck: "false",
          type: "email",
        }),
        label: i18n.text("form.email"),
        onUpdate: (value) =>
          CredentialsMessage.ChangedText({ field: "email", value }),
        value: values.email,
      }),
    name: () =>
      TextField(html, {
        ...shared,
        element: input.attr("autocomplete", "name"),
        label: i18n.text("form.name"),
        onUpdate: (value) =>
          CredentialsMessage.ChangedText({ field: "name", value }),
        value: values.name,
      }),
    password: () =>
      PasswordField(html, {
        ...shared,
        element: input.attrs({
          autocomplete: `${kind}-password`,
          enterkeyhint: "go",
          maxlength: `${passwordLength.maximum}`,
        }),
        hideLabel: i18n.text("password.hide"),
        hint:
          kind === "new"
            ? i18n.text("password.newHint", {
                length: `${passwordLength.minimum}`,
              })
            : undefined,
        isShown: isPasswordShown,
        label: i18n.text(`password.${kind}`),
        onShow: (isShown) => CredentialsMessage.ToggledPassword({ isShown }),
        onUpdate: (password) =>
          CredentialsMessage.ChangedPassword({ password }),
        showLabel: i18n.text("password.show"),
        value: values.password,
      }),
  };

  return draw[field]();
};
