import { NameSchema } from "@louver/contracts/text";
import { UserSchema } from "@louver/contracts/user/user";
import { UserRpcs } from "@louver/rpc/users";
import { TextField } from "@louver/ui/field";
import { Form } from "@louver/ui/form";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiRpc from "effect/ui/UiRpc";
import * as UiSchema from "effect/ui/UiSchema";
import * as Validation from "effect/ui/Validation";

import { LouverClient } from "../../api/services/louver-client.ts";
import { fieldProblem } from "../../components/field-problem.ts";
import { FormEnd } from "../../components/form-end.ts";
import { Texts } from "../../i18n.ts";
import { changeLayer } from "../../session/change-layer.ts";
import { GetCurrentUser } from "../../session/queries/get-current-user.ts";

class RunRename extends UiRpc.CommandService<RunRename>()("session/Rename", {
  client: LouverClient,
  group: UserRpcs,
  invalidates: () => [GetCurrentUser],
  tag: "users.rename",
}) {}

const Message = UiSchema.TaggedEnum({
  Changed: { name: Schema.String },
  Failed: {},
  Renamed: {},
  Submitted: {},
});

const validation = Validation.make({
  name: {
    isEmpty: (name: string) => Str.isEmpty(Str.trim(name)),
    required: "nameMissing",
  },
});

const problemOf = fieldProblem(Schema.Literals(["nameMissing"]));
const decodeName = Schema.decodeOption(NameSchema);

const RenameNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    form: validation.State,
    outcome: Schema.Literals(["failed", "none", "saved"]),
  }),
  name: "Rename",
  props: Schema.Struct({ user: UserSchema }),
  reads: { i18n: Texts },
}).make({
  init: ({ props }) => ({
    form: validation.init({ name: props.user.name }),
    outcome: "none",
  }),
  update: {
    Changed: (state, { name }) =>
      state.evolve({ form: validation.change("name", name), outcome: "none" }),
    Failed: (state) => state.evolve({ outcome: "failed" }),
    Renamed: (state) => state.evolve({ outcome: "saved" }),
    Submitted: (state) => {
      const form = validation.submit(state.model.form);
      const next = state.evolve({ form: () => form, outcome: "none" });

      return validation.validate(form).value.pipe(
        Option.flatMap(({ name }) => decodeName(name)),
        Option.match({
          onNone: () => next,
          onSome: (name) =>
            next.run(
              RunRename.make({ name }).pipe(
                Command.match({
                  onFailure: () => Message.Failed(),
                  onSuccess: () => Message.Renamed(),
                })
              )
            ),
        })
      );
    },
  },
  view: (html, { form, outcome }) => {
    const { i18n } = html.reads;
    const { fields } = validation.validate(form);

    return Form(html, {
      children: [
        TextField(html, {
          element: html.input.attrs({
            autocomplete: "name",
            enterkeyhint: "done",
          }),
          error: problemOf(fields.name).pipe(
            Option.map((problem) => i18n.text(`form.${problem}`)),
            Option.getOrUndefined
          ),
          key: "name",
          label: i18n.text("form.name"),
          onUpdate: (name) => Message.Changed({ name }),
          value: form.values.name,
        }),
        html.div.children(
          html.p
            .class("mb-1.5 font-semibold")
            .children(i18n.text("form.email")),
          html.p.class("wrap-anywhere").children(html.props.user.email)
        ),
        FormEnd(html, {
          error:
            outcome === "failed" ? i18n.text("form.unavailable") : undefined,
          isBusy: html.isRunning(RunRename),
          submit: i18n.text("profile.saveName"),
          success:
            outcome === "saved" ? i18n.text("profile.nameSaved") : undefined,
          variant: "primary",
        }),
      ],
      element: html.form
        .attrs({ "aria-labelledby": "profile-name", novalidate: "" })
        .class("grid gap-4"),
      onSubmit: Message.Submitted(),
    });
  },
});

/** The form that changes the name of the signed-in user. The email stays as it is. */
export const Rename = RenameNoDeps.pipe(
  Component.provide(changeLayer(RunRename))
);
