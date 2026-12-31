import { NameSchema } from "@louver/contracts/text";
import { UserSchema } from "@louver/contracts/user/user";
import { UserRpcs } from "@louver/rpc/users";
import { TextField } from "@louver/ui/field";
import { Form } from "@louver/ui/form";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiRpc from "effect/ui/UiRpc";
import * as UiSchema from "effect/ui/UiSchema";
import * as UiStruct from "effect/ui/UiStruct";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { FormEnd } from "#dashboard/components/form/form-end.ts";
import { NameForm } from "#dashboard/components/form/name-form.ts";
import { ListRevisions } from "#dashboard/flags/queries/list-revisions.ts";
import { ListEntries } from "#dashboard/projects/audit-log/list-entries.ts";
import { staleFlags } from "#dashboard/projects/queries/flags/list-flags.ts";
import { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import { ListUsers } from "#dashboard/projects/queries/project/list-users.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";
import { profileTexts } from "#dashboard/texts/areas/profile/profile-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

class RunRename extends UiRpc.CommandService<RunRename>()("session/RunRename", {
  client: LouverClient,
  group: UserRpcs,
  invalidates: () => [
    GetCurrentUser,
    ListEntries,
    ListPeople,
    ListRevisions,
    ListUsers,
    ...staleFlags(),
  ],
  tag: "users.rename",
}) {}

const Message = UiSchema.TaggedEnum({
  ChangedName: { name: Schema.String },
  ChangedSavedName: { name: Schema.String },
  FailedRunRename: {},
  SubmittedForm: {},
  SucceededRunRename: { name: NameSchema },
});

const RenameNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    form: NameForm.State,
    outcome: Schema.Literals(["failed", "none", "saved"]),
  }),
  name: "Rename",
  props: Schema.Struct({ user: UserSchema }),
  reads: { i18n: Texts },
  restore: (model) => UiStruct.evolve(model, { outcome: "none" }),
}).make({
  init: ({ props }) => ({
    form: NameForm.init(props.user.name),
    outcome: "none",
  }),
  onPropsChange: ({ user: { name } }, { user: { name: previous } }) =>
    name === previous ? undefined : Message.ChangedSavedName({ name }),
  update: {
    ChangedName: (state, { name }) =>
      state.evolve({
        form: NameForm.change(name),
        outcome: "none",
      }),
    ChangedSavedName: (state, { name }) =>
      state.evolve({ form: NameForm.follow(name) }),
    FailedRunRename: (state) => state.evolve({ outcome: "failed" }),
    SubmittedForm: (state) => {
      const form = NameForm.submit(state.model.form);
      const next = state.evolve({ form: () => form, outcome: "none" });

      return NameForm.value(form).pipe(
        Option.match({
          onNone: () => next,
          onSome: (name) =>
            next.run(
              RunRename.make({ name }).pipe(
                Command.match({
                  onFailure: () => Message.FailedRunRename(),
                  onSuccess: () => Message.SucceededRunRename({ name }),
                })
              )
            ),
        })
      );
    },
    SucceededRunRename: (state, { name }) =>
      Option.contains(NameForm.value(state.model.form), name)
        ? state.evolve({ outcome: "saved" })
        : state.model,
  },
  view: (html, { form, outcome }) => {
    const { i18n } = html.reads;
    const texts = profileTexts(i18n);

    return Form(html, {
      children: [
        TextField(html, {
          element: html.input.attrs({
            autocomplete: "name",
            enterkeyhint: "done",
          }),
          error: NameForm.problem(form).pipe(
            Option.map((problem) => i18n.text(`form.${problem}`)),
            Option.getOrUndefined
          ),
          key: "name",
          label: i18n.text("form.name"),
          onUpdate: (name) => Message.ChangedName({ name }),
          value: form.values.name,
        }),
        html.div.children(
          html.p
            .class("mb-1.5 font-semibold")
            .children(i18n.text("form.email")),
          html.p.class("wrap-anywhere").children(html.props.user.email)
        ),
        FormEnd(html, {
          i18n,
          error:
            outcome === "failed" ? i18n.text("form.unanswered") : undefined,
          isBusy: html.isRunning(RunRename),
          submit: texts.text("saveName"),
          success: outcome === "saved" ? texts.text("nameSaved") : undefined,
          variant: "primary",
        }),
      ],
      element: html.form
        .attrs({ "aria-labelledby": "profile-name", novalidate: "" })
        .class("grid gap-4"),
      onSubmit: Message.SubmittedForm(),
    });
  },
});

/** The form that changes the name of the signed-in user. The email stays as it is. */
export const Rename = RenameNoDeps.pipe(
  Component.provide(changeLayer(RunRename))
);
