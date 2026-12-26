import { PasswordLinkSchema } from "@louver/contracts/user/credentials";
import { Button } from "@louver/ui/button";
import { Check } from "@louver/ui/choices";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import { TextField } from "@louver/ui/field";
import { Form, focusInvalid } from "@louver/ui/form";
import { Icon } from "@louver/ui/icon";
import * as Bool from "effect/Boolean";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { changeLayer } from "../../session/change-layer.ts";
import { usersTexts } from "../../texts/areas/users/users-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import type { Translator } from "../../texts/i18n.ts";
import {
  ChangeProblemSchema,
  InvitedSchema,
  changeProblem,
} from "../changes/change.ts";
import {
  LinkShown,
  ShownLinkSchema,
  forget,
  shownLink,
} from "../password-link/link-shown.ts";
import { InviteForm } from "./invite-form.ts";
import { RunCreateUser } from "./run-create-user.ts";

const Events = UiSchema.TaggedEnum({ Invited: InvitedSchema.fields });

const FieldSchema = Schema.Literals(["email", "name"]);

const Message = UiSchema.TaggedEnum({
  Changed: { field: FieldSchema, value: Schema.String },
  Created: { link: PasswordLinkSchema, ...InvitedSchema.fields },
  Failed: { failure: ChangeProblemSchema },
  Submitted: {},
  TakenEmail: {},
  Toggled: { isOpen: Schema.Boolean },
  ToggledOwner: {},
});

const FormElement = Html.ref("InviteForm", "form");

const start = () => ({
  failure: Option.none(),
  form: InviteForm.empty(),
  invited: Option.none(),
  isOpen: false,
  isOwner: false,
  link: Option.none(),
});

const problemText = (
  i18n: Translator,
  problem: Option.Option.Value<ReturnType<typeof InviteForm.problem>>
) =>
  problem === "emailInvalid"
    ? i18n.text("form.emailInvalid")
    : usersTexts(i18n).text(`invite.${problem}`);

const Definition = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    failure: Schema.Option(ChangeProblemSchema),
    form: InviteForm.State,
    invited: Schema.Option(InvitedSchema),
    isOpen: Schema.Boolean,
    isOwner: Schema.Boolean,
    link: Schema.Option(ShownLinkSchema),
  }),
  name: "InviteUser",
  props: Schema.Struct({ address: Schema.String }),
  reads: { i18n: Texts },
  restore: false,
});

const fields = Definition.fragment(
  (
    html,
    options: Pick<ReturnType<typeof start>, "form" | "isOwner"> & {
      readonly failure: Option.Option<typeof ChangeProblemSchema.Type>;
    }
  ) => {
    const { failure, form, isOwner } = options;
    const { i18n } = html.reads;
    const texts = usersTexts(i18n);

    const field = (
      name: typeof FieldSchema.Type,
      element: ReturnType<typeof html.input.attrs>
    ) =>
      TextField(html, {
        element: element.attrs({ autocomplete: "off", required: "" }),
        error: InviteForm.problem(form, name).pipe(
          Option.map((problem) => problemText(i18n, problem)),
          Option.getOrUndefined
        ),
        key: name,
        label: i18n.text(`form.${name}`),
        onUpdate: (value) => Message.Changed({ field: name, value }),
        value: form.values[name],
      });

    return [
      field("name", html.input.attrs({ autocapitalize: "words" })),
      field(
        "email",
        html.input.attrs({
          autocapitalize: "none",
          autocorrect: "off",
          spellcheck: "false",
          type: "email",
        })
      ),
      Check(html, {
        hint: texts.text("invite.ownerHint"),
        isPicked: isOwner,
        label: texts.text("owner"),
        onPick: Message.ToggledOwner(),
      }),
      html.p
        .attr("role", "alert")
        .class("text-danger empty:hidden")
        .children(
          failure.pipe(
            Option.map((reason) => texts.text(`problem.${reason}`)),
            Option.getOrUndefined
          )
        ),
    ];
  }
);

const InviteUserNoDeps = Definition.make({
  init: start,
  update: {
    Changed: (state, { field, value }) =>
      state.evolve({ form: (form) => InviteForm.change(form, field, value) }),
    Created: (state, { isOwner, link, person }) =>
      state.evolve({
        invited: Option.some({ isOwner, person }),
        isOpen: true,
        link: Option.some(shownLink(link)),
      }),
    Failed: (state, { failure }) =>
      state.evolve({ failure: Option.some(failure) }),
    Submitted: (state) => {
      const form = InviteForm.submit(state.model.form);
      const { isOwner } = state.model;
      const next = state.evolve({ failure: Option.none(), form: () => form });

      return Option.match(InviteForm.details(form), {
        onNone: () => next,
        onSome: (details) =>
          next.run(
            RunCreateUser.make({ ...details, owner: isOwner }).pipe(
              Command.match({
                onFailure: (error) =>
                  Predicate.isTagged(error, "EmailTaken")
                    ? Message.TakenEmail()
                    : Message.Failed({ failure: changeProblem(error) }),
                onSuccess: ({ link, user }) =>
                  Message.Created({
                    isOwner,
                    link,
                    person: { id: user.id, name: user.name },
                  }),
              })
            )
          ),
      });
    },
    TakenEmail: (state) =>
      state.evolve({ form: InviteForm.taken }).run(focusInvalid(FormElement)),
    Toggled: (state, { isOpen }) => {
      if (isOpen) {
        return { ...start(), isOpen };
      }

      const closed = state.evolve({ isOpen, link: Option.map(forget) });

      return Option.match(state.model.invited, {
        onNone: () => closed,
        onSome: (invited) => closed.emit(Events.Invited(invited)),
      });
    },
    ToggledOwner: (state) => state.evolve({ isOwner: Bool.not }),
  },
  view: (html, { failure, form, invited, isOpen, isOwner, link }) => {
    const { i18n } = html.reads;
    const texts = usersTexts(i18n);

    return Dialog(html, {
      isOpen,
      children: (close) =>
        Option.match(link, {
          onNone: () => [
            Form(html, {
              children: [
                ...fields(html, { failure, form, isOwner }),
                DialogActions(html).children(
                  Button(html, { element: close }).children(
                    i18n.text("question.cancel")
                  ),
                  Button(html, {
                    busy: html.isRunning(RunCreateUser),
                    type: "submit",
                    variant: "primary",
                  }).children(texts.text("invite.submit"))
                ),
              ],
              element: html.form
                .ref(FormElement)
                .attr("novalidate", "")
                .class("mt-4 grid gap-4"),
              onSubmit: Message.Submitted(),
            }),
          ],
          onSome: (shown) => [
            LinkShown(html, {
              close,
              i18n,
              address: html.props.address,
              link: shown,
            }),
          ],
        }),
      description: Option.isSome(link) ? undefined : texts.text("invite.lead"),
      isLocked: Option.isSome(link),
      onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
      title: Option.match(invited, {
        onNone: () => texts.text("invite.open"),
        onSome: ({ person: { name } }) => texts.text("link.ready", { name }),
      }),
      trigger: (open) =>
        Button(html, { element: open }).children(
          Icon(html, "plus"),
          texts.text("invite.open")
        ),
    });
  },
});

/** The button that opens the form for a new user. The dialog then shows the link once, and `Invited` comes when it closes. */
export const InviteUser = InviteUserNoDeps.pipe(
  Component.provide(changeLayer(RunCreateUser))
);
