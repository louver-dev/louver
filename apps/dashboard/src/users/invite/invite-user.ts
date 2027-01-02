import { PasswordLinkSchema } from "@louver/contracts/user/credentials";
import { Check } from "@louver/ui/choices";
import { Dialog } from "@louver/ui/dialog";
import { ErrorText } from "@louver/ui/error-text";
import { TextField } from "@louver/ui/field";
import { Form, HeldFields, focusInvalid } from "@louver/ui/form";
import * as Bool from "effect/Boolean";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { AddButton } from "#dashboard/components/form/add-button.ts";
import { DialogButtons } from "#dashboard/components/form/dialog-buttons.ts";
import { SayUnsaved } from "#dashboard/session/take-back.ts";
import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";
import {
  ChangeProblemSchema,
  InvitedSchema,
  changeProblem,
} from "#dashboard/users/changes/change.ts";
import {
  LinkShown,
  ShownLinkSchema,
  forget,
  shownLink,
} from "#dashboard/users/password-link/link-shown.ts";

import { InviteForm } from "./invite-form.ts";
import { RunCreateUser } from "./run-create-user.ts";

const Events = UiSchema.TaggedEnum({ InvitedUser: InvitedSchema.fields });

const FieldSchema = Schema.Literals(["email", "name"]);

const Message = UiSchema.TaggedEnum({
  ChangedField: { field: FieldSchema, value: Schema.String },
  FailedRunCreateUser: { failure: ChangeProblemSchema },
  FoundEmailTaken: {},
  SubmittedForm: {},
  SucceededRunCreateUser: {
    link: PasswordLinkSchema,
    mailedTo: Schema.Option(Schema.String),
    ...InvitedSchema.fields,
  },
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
  isSending: false,
  link: Option.none(),
  mailedTo: Option.none(),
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
    isSending: Schema.Boolean,
    link: Schema.Option(ShownLinkSchema),
    mailedTo: Schema.Option(Schema.String),
  }),
  name: "InviteUser",
  props: Schema.Struct({ address: Schema.String }),
  reads: { i18n: Texts },
  restore: false,
});

const fields = Definition.fragment(
  (
    html,
    options: Pick<
      ReturnType<typeof start>,
      "form" | "isOwner" | "isSending"
    > & {
      readonly failure: Option.Option<typeof ChangeProblemSchema.Type>;
    }
  ) => {
    const { failure, form, isOwner, isSending } = options;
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
        onUpdate: (value) => Message.ChangedField({ field: name, value }),
        value: form.values[name],
      });

    return [
      HeldFields(html, { isHeld: isSending }).children(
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
        })
      ),
      ErrorText(html).children(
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
    ChangedField: (state, { field, value }) =>
      state.model.isSending
        ? state.model
        : state.evolve({
            form: (form) => InviteForm.change(form, field, value),
          }),
    FailedRunCreateUser: (state, { failure }) =>
      state.model.isOpen
        ? state.evolve({ failure: Option.some(failure), isSending: false })
        : state.set(start()).run(SayUnsaved.make()),
    FoundEmailTaken: (state) =>
      state.model.isOpen
        ? state
            .evolve({ form: InviteForm.taken, isSending: false })
            .run(focusInvalid(FormElement))
        : state.set(start()).run(SayUnsaved.make()),
    SubmittedForm: (state) => {
      if (state.model.isSending) {
        return state.model;
      }

      const form = InviteForm.submit(state.model.form);
      const { isOwner } = state.model;
      const next = state.evolve({ failure: Option.none(), form: () => form });

      return Option.match(InviteForm.details(form), {
        onNone: () => next,
        onSome: (details) =>
          next.evolve({ isSending: true }).run(
            RunCreateUser.make({
              ...details,
              language: state.reads.i18n.language,
              owner: isOwner,
            }).pipe(
              Command.match({
                onFailure: (error) =>
                  Predicate.isTagged(error, "EmailTaken")
                    ? Message.FoundEmailTaken()
                    : Message.FailedRunCreateUser({
                        failure: changeProblem(error),
                      }),
                onSuccess: ({ isMailed, link, user }) =>
                  Message.SucceededRunCreateUser({
                    isOwner,
                    link,
                    mailedTo: isMailed
                      ? Option.some(user.email)
                      : Option.none(),
                    person: Struct.pick(user, ["email", "id", "name"]),
                  }),
              })
            )
          ),
      });
    },
    SucceededRunCreateUser: (state, { isOwner, link, mailedTo, person }) =>
      state.evolve({
        invited: Option.some({ isOwner, person }),
        isOpen: true,
        isSending: false,
        link: Option.some(shownLink(link)),
        mailedTo,
      }),
    Toggled: (state, { isOpen }) => {
      if (isOpen) {
        return state.model.isSending
          ? state.evolve({ isOpen })
          : { ...start(), isOpen };
      }

      const closed = state.evolve({ isOpen, link: Option.map(forget) });

      return Option.match(state.model.invited, {
        onNone: () => closed,
        onSome: (invited) => closed.emit(Events.InvitedUser(invited)),
      });
    },
    ToggledOwner: (state) =>
      state.model.isSending ? state.model : state.evolve({ isOwner: Bool.not }),
  },
  view: (html, { failure, form, invited, link, ...model }) => {
    const { isOpen, isOwner, isSending, mailedTo } = model;
    const { i18n } = html.reads;
    const texts = usersTexts(i18n);

    return Dialog(html, {
      isOpen,
      children: (close) =>
        Option.match(link, {
          onNone: () => [
            Form(html, {
              children: [
                ...fields(html, { failure, form, isOwner, isSending }),
                DialogButtons(html, {
                  close,
                  i18n,
                  confirm: texts.text("invite.submit"),
                  isBusy: isSending,
                }),
              ],
              element: html.form
                .ref(FormElement)
                .attr("novalidate", "")
                .class("mt-4 grid gap-4"),
              onSubmit: Message.SubmittedForm(),
            }),
          ],
          onSome: (shown) => [
            LinkShown(html, {
              close,
              i18n,
              mailedTo,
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
        onSome: ({ person: { name } }) =>
          texts.text(Option.isSome(mailedTo) ? "link.mailed" : "link.ready", {
            name,
          }),
      }),
      trigger: (open) =>
        AddButton(html, { element: open, label: texts.text("invite.open") }),
    });
  },
});

/** The button that opens the form for a new user. The dialog then shows the link once, and `InvitedUser` comes when it closes. While the server works, the form takes no changes, and it opens with the same form again. */
export const InviteUser = InviteUserNoDeps.pipe(
  Component.provide(RunCreateUser.live)
);
