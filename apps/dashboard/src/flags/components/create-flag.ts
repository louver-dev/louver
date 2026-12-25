import { ProjectIdSchema } from "@louver/contracts/id";
import { UserIdSchema } from "@louver/contracts/user/user";
import { ManagementRpcs } from "@louver/rpc/management";
import { Button } from "@louver/ui/button";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import { TextField } from "@louver/ui/field";
import { Form, focusInvalid } from "@louver/ui/form";
import { Icon } from "@louver/ui/icon";
import * as Layer from "effect/Layer";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiRpc from "effect/ui/UiRpc";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "../../api/services/louver-client.ts";
import { Texts } from "../../i18n.ts";
import { NewFlag } from "../new-flag.ts";

class RunCreateFlag extends UiRpc.CommandService<RunCreateFlag>()(
  "flags/CreateFlag",
  { client: LouverClient, group: ManagementRpcs, tag: "flags.create" }
) {}

const RefusalSchema = Schema.Literals([
  "createFlag.forbidden",
  "createFlag.invalid",
  "form.unavailable",
]);

const FieldSchema = Schema.Literals(["key", "name"]);

const Message = UiSchema.TaggedEnum({
  Changed: { field: FieldSchema, value: Schema.String },
  Created: {},
  Failed: { refusal: RefusalSchema },
  FoundKeyTaken: {},
  Submitted: {},
  Toggled: { isOpen: Schema.Boolean },
});

const messageAfter = (error: string) =>
  Match.value(error).pipe(
    Match.when("KeyTaken", () => Message.FoundKeyTaken()),
    Match.when("Forbidden", () =>
      Message.Failed({ refusal: "createFlag.forbidden" })
    ),
    Match.when("InvalidFlag", () =>
      Message.Failed({ refusal: "createFlag.invalid" })
    ),
    Match.orElse(() => Message.Failed({ refusal: "form.unavailable" }))
  );

const FormElement = Html.ref("CreateFlagForm", "form");

const start = () => ({
  flag: NewFlag.empty(),
  isOpen: false,
  refusal: Option.none(),
});

const CreateFlagNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    flag: NewFlag.Schema,
    isOpen: Schema.Boolean,
    refusal: Schema.Option(RefusalSchema),
  }),
  name: "CreateFlag",
  props: Schema.Struct({ projectId: ProjectIdSchema, userId: UserIdSchema }),
  reads: { i18n: Texts },
}).make({
  init: start,
  update: {
    Changed: (state, { field, value }) =>
      state.evolve({ flag: (flag) => NewFlag.change(flag, field, value) }),
    Created: start,
    Failed: (state, { refusal }) =>
      state.evolve({ refusal: Option.some(refusal) }),
    FoundKeyTaken: (state) =>
      state.evolve({ flag: NewFlag.refuseKey }).run(focusInvalid(FormElement)),
    Submitted: (state) => {
      const { projectId, userId } = state.props;
      const flag = NewFlag.submit(state.model.flag);
      const next = state.evolve({ flag, refusal: Option.none() });

      return NewFlag.details(flag).pipe(
        Option.match({
          onNone: () => next,
          onSome: (details) =>
            next.run(
              RunCreateFlag.make({
                ...details,
                projectId,
                maintainerId: userId,
              }).pipe(
                Command.match({
                  onFailure: (error) => messageAfter(error._tag),
                  onSuccess: () => Message.Created(),
                })
              )
            ),
        })
      );
    },
    Toggled: (state, { isOpen }) => state.evolve({ isOpen }),
  },
  view: (html, { flag, isOpen, refusal }) => {
    const { i18n } = html.reads;

    const Field = (
      field: typeof FieldSchema.Type,
      options: { readonly element: typeof html.input; readonly hint?: string }
    ) =>
      TextField(html, {
        ...options,
        error: NewFlag.problem(flag, field).pipe(
          Option.map((problem) => i18n.text(`createFlag.${problem}`)),
          Option.getOrUndefined
        ),
        key: field,
        label: i18n.text(`createFlag.${field}`),
        onUpdate: (value) => Message.Changed({ field, value }),
        value: flag.fields.values[field],
      });

    return Dialog(html, {
      isOpen,
      children: (close) => [
        Form(html, {
          children: [
            Field("name", { element: html.input.attr("autocomplete", "off") }),
            Field("key", {
              element: html.input.attrs({
                autocapitalize: "none",
                autocomplete: "off",
                autocorrect: "off",
                spellcheck: "false",
              }),
              hint: i18n.text("createFlag.keyHint"),
            }),
            Option.match(refusal, {
              onNone: () => false,
              onSome: (text) =>
                html.p
                  .attr("role", "alert")
                  .class("text-danger")
                  .children(i18n.text(text)),
            }),
            DialogActions(html).children(
              Button(html, { element: close }).children(
                i18n.text("createFlag.cancel")
              ),
              Button(html, {
                busy: html.isRunning(RunCreateFlag),
                type: "submit",
                variant: "primary",
              }).children(i18n.text("createFlag.submit"))
            ),
          ],
          element: html.form
            .ref(FormElement)
            .attr("novalidate", "")
            .class("mt-4 grid gap-4"),
          onSubmit: Message.Submitted(),
        }),
      ],
      onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
      title: i18n.text("createFlag.open"),
      trigger: (open) =>
        Button(html, { element: open }).children(
          Icon(html, "plus"),
          i18n.text("createFlag.open")
        ),
    });
  },
});

/** The button that opens the form for a new flag. The new flag is off everywhere, and `userId` looks after it. */
export const CreateFlag = CreateFlagNoDeps.pipe(
  Component.provide(RunCreateFlag.layer.pipe(Layer.provide(LouverClient.layer)))
);
