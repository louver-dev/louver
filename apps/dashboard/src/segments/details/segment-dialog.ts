import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import {
  ProjectSegmentSchema,
  SegmentDetailsSchema,
} from "@louver/contracts/segment/segment";
import { Button } from "@louver/ui/button";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import { TextAreaField, TextField } from "@louver/ui/field";
import { Form, focusInvalid } from "@louver/ui/form";
import { Icon } from "@louver/ui/icon";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import * as Validation from "effect/ui/Validation";

import { fieldProblem } from "../../components/form/field-problem.ts";
import {
  nameAndKeyRules,
  typeInto,
} from "../../components/form/name-and-key.ts";
import { segmentsTexts } from "../../texts/areas/segments/segments-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import type { Translator } from "../../texts/i18n.ts";
import { RunCreateSegment } from "./run-create-segment.ts";
import { RunUpdateSegment } from "./run-update-segment.ts";

const FieldSchema = Schema.Literals(["description", "key", "name"]);

const ProblemSchema = Schema.Literals([
  "keyInvalid",
  "keyMissing",
  "keyTaken",
  "nameMissing",
  "textInvalid",
]);

const RefusalSchema = Schema.Literals(["forbidden", "missing", "unavailable"]);

const { description, name } = SegmentDetailsSchema.fields;

const isDescription: (text: string) => boolean = Schema.is(description);
const isName: (text: string) => boolean = Schema.is(name);

const validation = Validation.make({
  ...nameAndKeyRules,
  description: { rules: [[isDescription, "textInvalid"]] },
  name: { ...nameAndKeyRules.name, rules: [[isName, "textInvalid"]] },
});

const problemOf = fieldProblem(ProblemSchema);

const decodeDetails = Schema.decodeOption(
  Schema.Struct({ description, name, key: EntityKeySchema })
);

const Events = UiSchema.TaggedEnum({ Saved: { key: EntityKeySchema } });

const Message = UiSchema.TaggedEnum({
  Changed: { field: FieldSchema, value: Schema.String },
  FoundKeyTaken: {},
  Refused: { refusal: RefusalSchema },
  Saved: { key: EntityKeySchema },
  Submitted: {},
  Toggled: { isOpen: Schema.Boolean },
});

const FormElement = Html.ref("SegmentForm", "form");

const PropsSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  segment: Schema.optionalKey(ProjectSegmentSchema),
});

const start = ({ segment }: typeof PropsSchema.Type) => ({
  form: validation.init({
    description: segment?.description ?? "",
    key: segment?.key ?? "",
    name: segment?.name ?? "",
  }),
  isKeyEdited: segment !== undefined,
  isOpen: false,
  isSaving: false,
  refusal: Option.none(),
});

const answers = {
  onFailure: (error: { readonly _tag: string }) =>
    Match.value(error._tag).pipe(
      Match.when("KeyTaken", () => Message.FoundKeyTaken()),
      Match.when("Forbidden", () => Message.Refused({ refusal: "forbidden" })),
      Match.when("SegmentNotFound", () =>
        Message.Refused({ refusal: "missing" })
      ),
      Match.orElse(() => Message.Refused({ refusal: "unavailable" }))
    ),
  onSuccess: ({ key }: Pick<typeof ProjectSegmentSchema.Type, "key">) =>
    Message.Saved({ key }),
};

const whyRefused = (i18n: Translator, refusal: typeof RefusalSchema.Type) =>
  Match.value(refusal).pipe(
    Match.when("forbidden", () => i18n.text("createFlag.forbidden")),
    Match.when("missing", () => segmentsTexts(i18n).text("members.missing")),
    Match.when("unavailable", () => i18n.text("form.unavailable")),
    Match.exhaustive
  );

const SegmentDialogNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    form: validation.State,
    isKeyEdited: Schema.Boolean,
    isOpen: Schema.Boolean,
    isSaving: Schema.Boolean,
    refusal: Schema.Option(RefusalSchema),
  }),
  name: "SegmentDialog",
  props: PropsSchema,
  reads: { i18n: Texts },
}).make({
  init: ({ props }) => start(props),
  update: {
    Changed: (state, { field, value }) =>
      state.model.isSaving
        ? state.model
        : state.evolve(
            typeInto(state.model, {
              field,
              change: validation.change,
              text: value,
            })
          ),
    FoundKeyTaken: (state) =>
      state
        .evolve({
          form: validation.reject({ key: ["keyTaken"] }),
          isSaving: false,
        })
        .run(focusInvalid(FormElement)),
    Refused: (state, { refusal }) =>
      state.evolve({ isSaving: false, refusal: Option.some(refusal) }),
    Saved: (state, { key }) => {
      const next = state.set(start(state.props));

      return state.model.isOpen ? next.emit(Events.Saved({ key })) : next;
    },
    Submitted: (state) => {
      if (state.model.isSaving) {
        return state.model;
      }

      const { projectId, segment } = state.props;

      const form = validation.submit(
        validation.reject(state.model.form, { key: [] })
      );

      const next = state.evolve({ form: () => form, refusal: Option.none() });

      return validation.validate(form).value.pipe(
        Option.flatMap((values) =>
          decodeDetails({ ...values, name: Str.trim(values.name) })
        ),
        Option.match({
          onNone: () => next,
          onSome: ({ key, ...details }) => {
            const saving = next.evolve({ isSaving: true });

            return segment === undefined
              ? saving.run(
                  RunCreateSegment.make({ ...details, key, projectId }).pipe(
                    Command.match(answers)
                  )
                )
              : saving.run(
                  RunUpdateSegment.make({
                    ...details,
                    projectId,
                    segmentId: segment.id,
                  }).pipe(Command.match(answers))
                );
          },
        })
      );
    },
    Toggled: (state, { isOpen }) =>
      state.model.isSaving
        ? state.evolve({ isOpen })
        : state.set({ ...start(state.props), isOpen }),
  },
  view: (html, { form, isOpen, isSaving, refusal }) => {
    const { i18n } = html.reads;
    const { text } = segmentsTexts(i18n);
    const { fields } = validation.validate(form);
    const isNew = html.props.segment === undefined;
    const title = text(isNew ? "create.open" : "details.open");

    const Typed = (field: typeof FieldSchema.Type) => ({
      error: problemOf(fields[field]).pipe(
        Option.map((problem) =>
          problem === "keyTaken"
            ? text("details.keyTaken")
            : i18n.text(`createFlag.${problem}`)
        ),
        Option.getOrUndefined
      ),
      key: field,
      label: i18n.text(`createFlag.${field}`),
      onUpdate: (value: string) => Message.Changed({ field, value }),
      value: form.values[field],
    });

    return Dialog(html, {
      isOpen,
      title,
      children: (close) => [
        Form(html, {
          children: [
            html.div.class("grid gap-4", isSaving && "opacity-60").children(
              TextField(html, {
                ...Typed("name"),
                element: html.input.attrs({
                  autocomplete: "off",
                  required: "",
                }),
              }),
              isNew &&
                TextField(html, {
                  ...Typed("key"),
                  element: html.input
                    .attrs({
                      autocapitalize: "none",
                      autocomplete: "off",
                      autocorrect: "off",
                      required: "",
                      spellcheck: "false",
                    })
                    .class("font-mono"),
                  hint: i18n.text("createFlag.keyHint"),
                }),
              TextAreaField(html, {
                ...Typed("description"),
                hint: i18n.text("createFlag.optional"),
              })
            ),
            Option.match(refusal, {
              onNone: () => false,
              onSome: (known) =>
                html.p
                  .attr("role", "alert")
                  .class("text-danger")
                  .children(whyRefused(i18n, known)),
            }),
            DialogActions(html).children(
              Button(html, { element: close }).children(
                i18n.text("question.cancel")
              ),
              Button(html, {
                busy: isSaving,
                type: "submit",
                variant: "primary",
              }).children(text(isNew ? "create.submit" : "details.submit"))
            ),
          ],
          element: html.form
            .ref(FormElement)
            .attr("novalidate", "")
            .class("mt-4 grid gap-4"),
          onSubmit: Message.Submitted(),
        }),
      ],
      description: isNew ? text("create.lead") : undefined,
      onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
      trigger: (open) =>
        Button(html, { element: open }).children(
          isNew && Icon(html, "plus"),
          title
        ),
    });
  },
});

/**
 * The button that opens the form for a new segment, or for the name and the description of
 * `segment`. `Saved` has the key of the segment, unless the person closed the form before.
 */
export const SegmentDialog = SegmentDialogNoDeps.pipe(
  Component.provide([RunCreateSegment.live, RunUpdateSegment.live])
);
