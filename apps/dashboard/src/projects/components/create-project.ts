import { EntityKeySchema } from "@louver/contracts/key";
import { Button } from "@louver/ui/button";
import { ErrorText } from "@louver/ui/error-text";
import { Form, focusInvalid } from "@louver/ui/form";
import * as Fn from "effect/Function";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";
import * as Validation from "effect/ui/Validation";

import { BusyStatus } from "#dashboard/components/form/busy-status.ts";
import { fieldProblem } from "#dashboard/components/form/field-problem.ts";
import {
  decodeNameAndKey,
  nameAndKeyRules,
  typeInto,
} from "#dashboard/components/form/name-and-key.ts";
import { NameAndKeyFields } from "#dashboard/components/form/naming-fields.ts";
import {
  environmentNames,
  environmentsNamed,
} from "#dashboard/projects/first-environments.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { newProjectTexts } from "#dashboard/texts/areas/new-project/new-project-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { EnvironmentsField } from "./environments-field.ts";
import { RunCreateProject } from "./run-create-project.ts";

const problemOf = fieldProblem(
  Schema.Literals([
    "keyInvalid",
    "keyMissing",
    "keyTaken",
    "nameMissing",
    "nameTooLong",
  ])
);

const RefusalSchema = Schema.Literals(["forbidden", "unavailable"]);

const Message = UiSchema.TaggedEnum({
  ChangedField: {
    field: Schema.Literals(["key", "name"]),
    value: Schema.String,
  },
  FailedRunCreateProject: { refusal: RefusalSchema },
  FoundKeyTaken: {},
  PickedEnvironments: { names: Schema.Array(Schema.String) },
  SubmittedForm: {},
  SucceededRunCreateProject: { projectKey: EntityKeySchema },
});

const validation = Validation.make(nameAndKeyRules);

const messageAfter = (error: string) =>
  Match.value(error).pipe(
    Match.when("KeyTaken", () => Message.FoundKeyTaken()),
    Match.when("Forbidden", () =>
      Message.FailedRunCreateProject({ refusal: "forbidden" })
    ),
    Match.orElse(() =>
      Message.FailedRunCreateProject({ refusal: "unavailable" })
    )
  );

const FormElement = Html.ref("CreateProjectForm", "form");

const start = () => ({
  environments: environmentNames,
  form: validation.init({ key: "", name: "" }),
  isKeyEdited: false,
  isSaving: false,
  refusal: Option.none(),
});

const CreateProjectNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    environments: Schema.Array(Schema.String),
    form: validation.State,
    isKeyEdited: Schema.Boolean,
    isSaving: Schema.Boolean,
    refusal: Schema.Option(RefusalSchema),
  }),
  name: "CreateProject",
  reads: { i18n: Texts },
  restore: (model) =>
    model.isSaving ? start() : { ...model, refusal: Option.none() },
}).make({
  init: start,
  update: {
    ChangedField: (state, { field, value }) => {
      if (state.model.isSaving) {
        return state.model;
      }

      return state.evolve(
        typeInto(state.model, { field, change: validation.change, text: value })
      );
    },
    FailedRunCreateProject: (state, { refusal }) =>
      state.evolve({ isSaving: false, refusal: Option.some(refusal) }),
    FoundKeyTaken: (state) =>
      state
        .evolve({
          form: validation.reject({ key: ["keyTaken"] }),
          isSaving: false,
        })
        .run(focusInvalid(FormElement)),
    PickedEnvironments: (state, { names }) =>
      state.model.isSaving
        ? state.model
        : state.evolve({ environments: names }),
    SubmittedForm: (state) => {
      if (state.model.isSaving) {
        return state.model;
      }

      const form = Fn.pipe(
        state.model.form,
        validation.reject({ key: [] }),
        validation.submit
      );

      const next = state.evolve({ form: () => form, refusal: Option.none() });

      return validation.validate(form).value.pipe(
        Option.flatMap(decodeNameAndKey),
        Option.match({
          onNone: () => next,
          onSome: (project) =>
            next.evolve({ isSaving: true }).run(
              RunCreateProject.make({
                ...project,
                environments: environmentsNamed(state.model.environments),
              }).pipe(
                Command.match({
                  onFailure: (error) => messageAfter(error._tag),
                  onSuccess: ({ key }) =>
                    Message.SucceededRunCreateProject({ projectKey: key }),
                }),
                Command.afterRefetch("10 seconds")
              )
            ),
        })
      );
    },
    SucceededRunCreateProject: (state, { projectKey }) =>
      state
        .set(state.model)
        .run(
          Router.replace(
            AppRoute,
            AppRoute.Flags({ params: { projectKey } })
          ).pipe(Command.asNoop)
        ),
  },
  view: (html, { environments, form, isSaving, refusal }) => {
    const { i18n } = html.reads;
    const texts = newProjectTexts(i18n);
    const { fields } = validation.validate(form);

    return Form(html, {
      children: [
        ...NameAndKeyFields(html, {
          fieldOf: (field) => ({
            error: problemOf(fields[field]).pipe(
              Option.map((problem) => texts.text(problem)),
              Option.getOrUndefined
            ),
            label: texts.text(field),
            onUpdate: (value) => Message.ChangedField({ field, value }),
            value: form.values[field],
          }),
          keyHint: texts.text("keyHint"),
        }),
        EnvironmentsField(html, {
          i18n,
          onPick: (names) => Message.PickedEnvironments({ names }),
          picked: environments,
        }),
        ErrorText(html).children(
          Option.match(refusal, {
            onNone: () => false,
            onSome: (why) => texts.text(why),
          })
        ),
        BusyStatus(html, { i18n, isBusy: isSaving }),
        Button(html, {
          busy: isSaving,
          type: "submit",
          variant: "primary",
        })
          .class("justify-self-start")
          .children(texts.text("submit")),
      ],
      element: html.form
        .ref(FormElement)
        .attr("novalidate", "")
        .class("grid max-w-90 gap-4"),
      onSubmit: Message.SubmittedForm(),
    });
  },
});

/** The form for a new project with its first environments. It then opens the flags of the project. */
export const CreateProject = CreateProjectNoDeps.pipe(
  Component.provide(changeLayer(RunCreateProject))
);
