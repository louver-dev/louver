import { ManagementRpcs } from "@louver/rpc/management";
import { Button } from "@louver/ui/button";
import { TextField } from "@louver/ui/field";
import { Form, focusInvalid } from "@louver/ui/form";
import * as Fn from "effect/Function";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiRpc from "effect/ui/UiRpc";
import * as UiSchema from "effect/ui/UiSchema";
import * as Validation from "effect/ui/Validation";

import { LouverClient } from "../../api/services/louver-client.ts";
import { fieldProblem } from "../../components/form/field-problem.ts";
import {
  decodeNameAndKey,
  keyAfter,
  nameAndKeyRules,
} from "../../components/form/name-and-key.ts";
import { changeLayer } from "../../session/change-layer.ts";
import { Texts } from "../../texts/i18n.ts";
import { ListProjects } from "../queries/list-projects.ts";

class RunCreateProject extends UiRpc.CommandService<RunCreateProject>()(
  "projects/CreateProject",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: () => [ListProjects],
    tag: "projects.create",
  }
) {}

const ProblemSchema = Schema.Literals([
  "forbidden",
  "keyInvalid",
  "keyMissing",
  "keyTaken",
  "nameMissing",
  "unavailable",
]);

const problemOf = fieldProblem(ProblemSchema);

const Message = UiSchema.TaggedEnum({
  Changed: { field: Schema.Literals(["key", "name"]), value: Schema.String },
  Created: {},
  Failed: { problem: ProblemSchema },
  Submitted: {},
});

const validation = Validation.make(nameAndKeyRules);

const problemAfter = (error: string) =>
  Match.value(error).pipe(
    Match.when("Forbidden", () => "forbidden" as const),
    Match.when("KeyTaken", () => "keyTaken" as const),
    Match.orElse(() => "unavailable" as const)
  );

const FormElement = Html.ref("CreateProjectForm", "form");

const CreateProjectNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    form: validation.State,
    isKeyEdited: Schema.Boolean,
    isSaving: Schema.Boolean,
  }),
  name: "CreateProject",
  reads: { i18n: Texts },
}).make({
  init: () => ({
    form: validation.init({ key: "", name: "" }),
    isKeyEdited: false,
    isSaving: false,
  }),
  update: {
    Changed: (state, { field, value }) => {
      if (state.model.isSaving) {
        return state.model;
      }

      const { isKeyEdited, suggestedKey } = keyAfter(state.model, {
        field,
        text: value,
      });

      const form = validation.change(state.model.form, field, value);

      return {
        ...state.model,
        isKeyEdited,
        form: Option.match(suggestedKey, {
          onNone: () => form,
          onSome: (key) => validation.change(form, "key", key),
        }),
      };
    },
    Created: (state) => state.evolve({ isSaving: false }),
    Failed: (state, { problem }) =>
      state
        .evolve({
          form: validation.reject({ key: [problem] }),
          isSaving: false,
        })
        .run(focusInvalid(FormElement)),
    Submitted: (state) => {
      if (state.model.isSaving) {
        return state.model;
      }

      const form = Fn.pipe(
        state.model.form,
        validation.reject({ key: [] }),
        validation.submit
      );

      return validation.validate(form).value.pipe(
        Option.flatMap(decodeNameAndKey),
        Option.match({
          onNone: () => state.evolve({ form: () => form }),
          onSome: (project) =>
            state.evolve({ form: () => form, isSaving: true }).run(
              RunCreateProject.make(project).pipe(
                Command.match({
                  onFailure: (error) =>
                    Message.Failed({ problem: problemAfter(error._tag) }),
                  onSuccess: () => Message.Created(),
                })
              )
            ),
        })
      );
    },
  },
  view: (html, { form, isSaving }) => {
    const { i18n } = html.reads;
    const { fields } = validation.validate(form);

    const errorOf = (field: "key" | "name") =>
      problemOf(fields[field]).pipe(
        Option.map((problem) => i18n.text(`createProject.${problem}`)),
        Option.getOrUndefined
      );

    return Form(html, {
      children: [
        TextField(html, {
          element: html.input.attrs({ autocomplete: "off", required: "" }),
          error: errorOf("name"),
          key: "name",
          label: i18n.text("createProject.name"),
          onUpdate: (value) => Message.Changed({ field: "name", value }),
          value: form.values.name,
        }),
        TextField(html, {
          element: html.input.attrs({
            autocapitalize: "none",
            autocomplete: "off",
            autocorrect: "off",
            required: "",
            spellcheck: "false",
          }),
          error: errorOf("key"),
          hint: i18n.text("createProject.keyHint"),
          key: "key",
          label: i18n.text("createProject.key"),
          onUpdate: (value) => Message.Changed({ field: "key", value }),
          value: form.values.key,
        }),
        Button(html, {
          busy: isSaving,
          type: "submit",
          variant: "primary",
        })
          .class("justify-self-start")
          .children(i18n.text("createProject.submit")),
      ],
      element: html.form
        .ref(FormElement)
        .attr("novalidate", "")
        .class("grid max-w-90 gap-4"),
      onSubmit: Message.Submitted(),
    });
  },
});

/** Creates a project. The list of projects then has it. */
export const CreateProject = CreateProjectNoDeps.pipe(
  Component.provide(changeLayer(RunCreateProject))
);
