import { Button } from "@louver/ui/button";
import { CopyLine } from "@louver/ui/copy-line";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import { SelectField, TextField } from "@louver/ui/field";
import { Form } from "@louver/ui/form";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";

import { NameForm } from "../../components/form/name-form.ts";
import { SecretSchema } from "../../domain/session/secret.ts";
import { Texts } from "../../i18n.ts";
import type { Translator } from "../../i18n.ts";
import { copyTexts } from "../copy-texts.ts";
import { NewTokenMessage } from "./messages.ts";
import { SendNewToken } from "./send-new-token.ts";
import { TokenForm } from "./token-form.ts";
import type { Lifetime, TokenFormState } from "./token-form.ts";

const hiddenSecret = "••••••••••••";

const start = () => ({
  form: TokenForm.empty(),
  hasFailed: false,
  isCreated: false,
  isOpen: false,
  secret: Option.none(),
});

const Definition = Html.component({
  message: NewTokenMessage,
  model: Schema.Struct({
    form: TokenForm.Schema,
    hasFailed: Schema.Boolean,
    isCreated: Schema.Boolean,
    isOpen: Schema.Boolean,
    secret: Schema.Option(SecretSchema),
  }),
  name: "CreateToken",
  reads: { i18n: Texts },
  restore: false,
});

const lifetimeText = (
  i18n: Translator,
  form: TokenFormState,
  lifetime: Lifetime
) =>
  i18n.text(`createToken.${lifetime}`, {
    date: Option.match(form.limit, {
      onNone: () => "",
      onSome: ({ latest }) => i18n.date(latest),
    }),
  });

const CreateTokenNoDeps = Definition.make({
  init: start,
  update: {
    ChangedName: (state, { name }) =>
      state.evolve({ form: (form) => TokenForm.changeName(form, name) }),
    Created: (state, { secret }) =>
      state.evolve({
        isCreated: true,
        isOpen: true,
        secret: Option.some(secret),
      }),
    Failed: (state) => state.evolve({ hasFailed: true }),
    FoundLimit: (state, limit) =>
      state.evolve({ form: (form) => TokenForm.restrict(form, limit) }),
    PickedLifetime: (state, { lifetime }) =>
      state.evolve({ form: (form) => ({ ...form, lifetime }) }),
    Submitted: (state) => {
      const form = TokenForm.submit(state.model.form);
      const next = state.evolve({ form: () => form, hasFailed: false });

      return Option.match(TokenForm.details(form), {
        onNone: () => next,
        onSome: (details) => next.run(SendNewToken.make(details)),
      });
    },
    Toggled: (state, { isOpen }) =>
      isOpen
        ? { ...start(), isOpen }
        : state.evolve({ isOpen, secret: Option.none() }),
  },
  view: (html, { form, hasFailed, isCreated, isOpen, secret }) => {
    const { i18n } = html.reads;

    const fields = () => [
      TextField(html, {
        element: html.input.attr("autocomplete", "off"),
        error: NameForm.problem(form.name).pipe(
          Option.map((problem) => i18n.text(`createToken.${problem}`)),
          Option.getOrUndefined
        ),
        hint: i18n.text("createToken.nameHint"),
        key: "name",
        label: i18n.text("form.name"),
        onUpdate: (name) => NewTokenMessage.ChangedName({ name }),
        value: form.name.values.name,
      }),
      SelectField(html, {
        items: Arr.map(TokenForm.lifetimes(form), (lifetime) => ({
          label: lifetimeText(i18n, form, lifetime),
          value: lifetime,
        })),
        key: "lifetime",
        label: i18n.text("tokens.expiresAt"),
        onPick: (lifetime) => NewTokenMessage.PickedLifetime({ lifetime }),
        value: form.lifetime,
      }),
      html.p
        .attr("role", "alert")
        .class("text-danger empty:hidden")
        .children(
          hasFailed && i18n.text("form.unavailable"),
          form.lifetime === "latest" && i18n.text("createToken.limited")
        ),
    ];

    return Dialog(html, {
      isOpen,
      children: (close) => [
        !isCreated &&
          Form(html, {
            children: [
              ...fields(),
              DialogActions(html).children(
                Button(html, { element: close }).children(
                  i18n.text("question.cancel")
                ),
                Button(html, {
                  busy: html.isRunning(SendNewToken),
                  type: "submit",
                  variant: "primary",
                }).children(i18n.text("createToken.submit"))
              ),
            ],
            element: html.form.attr("novalidate", "").class("mt-4 grid gap-4"),
            onSubmit: NewTokenMessage.Submitted(),
          }),
        isCreated &&
          html.div.class("mt-4").children(
            CopyLine(html, {
              props: {
                hint: i18n.text("createToken.onlyNow"),
                id: "new-token",
                label: i18n.text("tokens.token"),
                startsFocused: true,
                texts: copyTexts(i18n),
                value: Option.getOrElse(secret, () => hiddenSecret),
              },
            }),
            DialogActions(html).children(
              Button(html, { element: close, variant: "primary" }).children(
                i18n.text("createToken.done")
              )
            )
          ),
      ],
      isLocked: isCreated,
      onToggle: (isNextOpen) => NewTokenMessage.Toggled({ isOpen: isNextOpen }),
      title: i18n.text(isCreated ? "createToken.copy" : "createToken.open"),
      trigger: (open) =>
        Button(html, { element: open }).children(
          Icon(html, "plus"),
          i18n.text("createToken.open")
        ),
    });
  },
});

/** The button that opens the form for a new access token. The dialog then shows the secret once, and forgets it when it closes. */
export const CreateToken = CreateTokenNoDeps.pipe(
  Component.provide(SendNewToken.layer)
);
