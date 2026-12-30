import { passwordLength } from "@louver/contracts/user/credentials";
import { Check } from "@louver/ui/choices";
import { PasswordField, TextField } from "@louver/ui/field";
import * as Arr from "effect/Array";
import * as Redacted from "effect/Redacted";
import * as Html from "effect/ui/html/Html";

import { signInCodeTexts } from "#dashboard/texts/areas/sign-in-code/sign-in-code-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { fieldsOf } from "./fields.ts";
import type { FieldSchema } from "./fields.ts";
import { CredentialsForm } from "./form.ts";
import type { Form } from "./form.ts";
import { CredentialsMessage } from "./messages.ts";

/** The first field of the form, for the focus after the form asks for something else. */
export const FirstField = Html.ref("FirstCredential", "input");

const codeOf = {
  "app-code": {
    attributes: {
      autocomplete: "one-time-code",
      enterkeyhint: "go",
      inputmode: "numeric",
    },
    label: (i18n: Translator) => signInCodeTexts(i18n).text("app"),
  },
  "backup-code": {
    attributes: { autocomplete: "off", enterkeyhint: "go", inputmode: "text" },
    label: (i18n: Translator) => signInCodeTexts(i18n).text("backup"),
  },
  other: {
    attributes: {
      autocomplete: "one-time-code",
      enterkeyhint: "next",
      inputmode: "text",
    },
    label: (i18n: Translator) => i18n.text("form.code"),
  },
} as const;

const CredentialsField = (
  html: Html.H<typeof CredentialsMessage.Type>,
  options: {
    readonly describedBy: string | undefined;
    readonly field: typeof FieldSchema.Type;
    readonly form: Form;
    readonly i18n: Translator;
    readonly isFirst: boolean;
    readonly isPasswordShown: boolean;
  }
) => {
  const { describedBy, field, form, i18n, isFirst, isPasswordShown } = options;
  const { values } = form;
  const { step } = values;
  const kind = step === "sign-in" ? "current" : "new";

  const code =
    codeOf[step === "app-code" || step === "backup-code" ? step : "other"];

  const input = (isFirst ? html.input.ref(FirstField) : html.input)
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
          ...code.attributes,
          autocapitalize: "none",
          autocorrect: "off",
          spellcheck: "false",
        }),
        label: code.label(i18n),
        onUpdate: (value) =>
          CredentialsMessage.ChangedCode({ code: Redacted.make(value) }),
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

/** The fields of the current step, with their labels and what is wrong with them. A step with a code also asks whether to remember the browser. */
export const CredentialsFields = (
  html: Html.H<typeof CredentialsMessage.Type>,
  options: {
    /** The id of a text that a screen reader has to read with the first field. */
    readonly describedBy: string | undefined;
    readonly form: Form;
    readonly i18n: Translator;
    readonly isPasswordShown: boolean;
  }
) => {
  const { describedBy, form, i18n, isPasswordShown } = options;
  const { isTrusted, step } = form.values;

  return [
    ...Arr.map(fieldsOf[step], (field, index) =>
      CredentialsField(html, {
        field,
        form,
        i18n,
        isPasswordShown,
        describedBy: index === 0 ? describedBy : undefined,
        isFirst: index === 0,
      })
    ),
    (step === "app-code" || step === "backup-code") &&
      html.div.class("mt-1.5 mb-5").children(
        Check(html, {
          hint: signInCodeTexts(i18n).text("trustHint"),
          isPicked: isTrusted,
          label: signInCodeTexts(i18n).text("trust"),
          onPick: CredentialsMessage.ToggledTrust(),
        })
      ),
  ];
};
