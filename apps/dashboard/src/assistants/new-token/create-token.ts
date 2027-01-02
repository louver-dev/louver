import { Dialog } from "@louver/ui/dialog";
import { ErrorText } from "@louver/ui/error-text";
import { SelectField, TextField } from "@louver/ui/field";
import { Form, HeldFields } from "@louver/ui/form";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";

import {
  chosenState,
  limitsQueries,
} from "#dashboard/assistants/limits/chosen-state.ts";
import { LimitsFields } from "#dashboard/assistants/limits/limits-fields.ts";
import { ShownOnce } from "#dashboard/components/copy/shown-once.ts";
import { AddButton } from "#dashboard/components/form/add-button.ts";
import { DialogButtons } from "#dashboard/components/form/dialog-buttons.ts";
import { NameForm } from "#dashboard/components/form/name-form.ts";
import { SecretSchema } from "#dashboard/domain/session/secret.ts";
import { RefreshProjects } from "#dashboard/projects/queries/projects/find-projects.ts";
import { SayUnsaved } from "#dashboard/session/take-back.ts";
import { assistantsTexts } from "#dashboard/texts/areas/assistants/assistants-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { NewTokenEvent, NewTokenMessage } from "./messages.ts";
import { SendNewToken } from "./send-new-token.ts";
import { TokenForm } from "./token-form.ts";
import type { Lifetime, TokenFormState } from "./token-form.ts";

const start = () => ({
  form: TokenForm.empty(),
  hasFailed: false,
  isCreated: false,
  isOpen: false,
  isSending: false,
  secret: Option.none(),
});

const Definition = Html.component({
  events: NewTokenEvent,
  message: NewTokenMessage,
  model: Schema.Struct({
    form: TokenForm.Schema,
    hasFailed: Schema.Boolean,
    isCreated: Schema.Boolean,
    isOpen: Schema.Boolean,
    isSending: Schema.Boolean,
    secret: Schema.Option(SecretSchema),
  }),
  name: "CreateToken",
  queries: limitsQueries(
    ({
      model: { form, isOpen },
    }: {
      readonly model: {
        readonly form: TokenFormState;
        readonly isOpen: boolean;
      };
    }) => Option.liftPredicate(form.limits, () => isOpen)
  ),
  reads: { i18n: Texts },
  restore: false,
});

const lifetimeText = (
  texts: ReturnType<typeof assistantsTexts>,
  form: TokenFormState,
  lifetime: Lifetime
) =>
  texts.text(`createToken.${lifetime}`, {
    date: Option.match(form.limit, {
      onNone: () => "",
      onSome: ({ latest }) => texts.date(latest),
    }),
  });

const CreateTokenNoDeps = Definition.make({
  init: start,
  update: {
    ChangedLimits: (state, { change }) =>
      state.model.isSending
        ? state.model
        : state.evolve({
            form: (form) => TokenForm.changeLimits(form, change),
          }),
    ChangedName: (state, { name }) =>
      state.model.isSending
        ? state.model
        : state.evolve({ form: (form) => TokenForm.changeName(form, name) }),
    FailedSendNewToken: (state) =>
      state.model.isOpen
        ? state.evolve({ hasFailed: true, isSending: false })
        : state.set(start()).run(SayUnsaved.make()),
    FoundLimit: (state, limit) =>
      state.model.isOpen
        ? state.evolve({
            form: (form) => TokenForm.restrict(form, limit),
            isSending: false,
          })
        : state.set(start()).run(SayUnsaved.make()),
    PickedLifetime: (state, { lifetime }) =>
      state.model.isSending
        ? state.model
        : state.evolve({ form: (form) => ({ ...form, lifetime }) }),
    PressedRetry: (state) => state.run(RefreshProjects.make()),
    SubmittedForm: (state) => {
      if (state.model.isSending) {
        return state.model;
      }

      const known = chosenState(state.model.form.limits, state.queries);
      const form = TokenForm.submit(state.model.form, known);
      const next = state.evolve({ form: () => form, hasFailed: false });

      return Option.match(TokenForm.details(form, known), {
        onNone: () => next,
        onSome: (details) =>
          next.evolve({ isSending: true }).run(SendNewToken.make(details)),
      });
    },
    SucceededSendNewToken: (state, { secret, token }) =>
      state
        .evolve({
          isCreated: true,
          isOpen: true,
          isSending: false,
          secret: Option.some(secret),
        })
        .emit(NewTokenEvent.CreatedToken({ token })),
    Toggled: (state, { isOpen }) =>
      isOpen && !state.model.isSending
        ? { ...start(), isOpen }
        : state.evolve({ isOpen, secret: Option.none() }),
  },
  view: (html, { form, hasFailed, isCreated, secret, ...model }) => {
    const { isOpen, isSending } = model;
    const { i18n } = html.reads;
    const texts = assistantsTexts(i18n);
    const known = chosenState(form.limits, html.queries);

    const fields = () => [
      TextField(html, {
        element: html.input.attr("autocomplete", "off"),
        error: NameForm.problem(form.name).pipe(
          Option.map((problem) => texts.text(`createToken.${problem}`)),
          Option.getOrUndefined
        ),
        hint: texts.text("createToken.nameHint"),
        key: "name",
        label: i18n.text("form.name"),
        onUpdate: (name) => NewTokenMessage.ChangedName({ name }),
        value: form.name.values.name,
      }),
      SelectField(html, {
        items: Arr.map(TokenForm.lifetimes(form), (lifetime) => ({
          label: lifetimeText(texts, form, lifetime),
          value: lifetime,
        })),
        key: "lifetime",
        label: texts.text("tokens.expiresAt"),
        onPick: (lifetime) => NewTokenMessage.PickedLifetime({ lifetime }),
        value: form.lifetime,
      }),
      LimitsFields(html, {
        i18n,
        known,
        answers: html.queries,
        form: form.limits,
        onChange: (change) => NewTokenMessage.ChangedLimits({ change }),
        onRetry: NewTokenMessage.PressedRetry(),
      }),
    ];

    const problems = () =>
      ErrorText(html).children(
        hasFailed && i18n.text("form.unanswered"),
        form.lifetime === "latest" && texts.text("createToken.limited")
      );

    return Dialog(html, {
      isOpen,
      children: (close) => [
        !isCreated &&
          Form(html, {
            children: [
              HeldFields(html, { isHeld: isSending }).children(...fields()),
              problems(),
              DialogButtons(html, {
                close,
                i18n,
                confirm: texts.text("createToken.submit"),
                isBlocked: known.isBlocked,
                isBusy: isSending,
              }),
            ],
            element: html.form.attr("novalidate", "").class("mt-4 grid gap-4"),
            onSubmit: NewTokenMessage.SubmittedForm(),
          }),
        isCreated &&
          ShownOnce(html, {
            close,
            i18n,
            secret,
            hint: texts.text("createToken.onlyNow"),
            id: "new-token",
            label: texts.text("tokens.token"),
          }),
      ],
      isLocked: isCreated,
      onToggle: (isNextOpen) => NewTokenMessage.Toggled({ isOpen: isNextOpen }),
      title: texts.text(isCreated ? "createToken.copy" : "createToken.open"),
      trigger: (open) =>
        AddButton(html, {
          element: open,
          label: texts.text("createToken.open"),
        }),
    });
  },
});

/** The button that opens the form for a new access token. The dialog then shows the secret once, and forgets it when it closes. While the server works, the form takes no changes, and it opens with the same form again. */
export const CreateToken = CreateTokenNoDeps.pipe(
  Component.provide(SendNewToken.layer)
);
