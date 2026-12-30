import { EntityKeySchema } from "@louver/contracts/key";
import { SegmentDetailsSchema } from "@louver/contracts/segment/segment";
import { Button } from "@louver/ui/button";
import { Dialog } from "@louver/ui/dialog";
import { TextAreaField, TextField } from "@louver/ui/field";
import { Icon } from "@louver/ui/icon";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";
import * as Validation from "effect/ui/Validation";

import { DialogForm } from "#dashboard/components/form/dialog-form.ts";
import { fieldProblem } from "#dashboard/components/form/field-problem.ts";
import {
  detailsRules,
  typeInto,
} from "#dashboard/components/form/name-and-key.ts";
import { NameAndKeyFields } from "#dashboard/components/form/naming-fields.ts";
import { OthersNote } from "#dashboard/components/form/others-note.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const FieldSchema = Schema.Literals(["description", "key", "name"]);

const { description, name } = SegmentDetailsSchema.fields;

const validation = Validation.make(detailsRules);

const problemOf = fieldProblem(
  Schema.Literals([
    "descriptionTooLong",
    "keyInvalid",
    "keyMissing",
    "keyTaken",
    "nameMissing",
    "nameTooLong",
    "textInvalid",
  ])
);

const decode = Schema.decodeOption(
  Schema.Struct({ description, name, key: EntityKeySchema })
);

const RefusalSchema = Schema.Literals([
  "conflict",
  "forbidden",
  "missing",
  "unavailable",
]);

const ModelSchema = Schema.Struct({
  form: validation.State,
  isOpen: Schema.Boolean,
  isSaving: Schema.Boolean,
  refusal: Schema.Option(RefusalSchema),
});

/** The model of a dialog for a segment, and its steps. */
export const SegmentForm = {
  FieldSchema,
  ModelSchema,
  RefusalSchema,
  change: validation.change,
  open: (values: (typeof validation.State.Type)["values"]) => ({
    form: validation.init(values),
    isOpen: false,
    isSaving: false,
    refusal: Option.none(),
  }),
  /** Reads the error of a save. */
  refusal: (error: { readonly _tag: string }) =>
    Match.value(error._tag).pipe(
      Match.withReturnType<typeof RefusalSchema.Type>(),
      Match.when("Forbidden", () => "forbidden"),
      Match.when("RevisionConflict", () => "conflict"),
      Match.when("SegmentNotFound", () => "missing"),
      Match.orElse(() => "unavailable")
    ),
  /** The form after the server said that another segment has the key. */
  refuseKey: validation.reject({ key: ["keyTaken"] }),
  /** `details` are the ones to send, unless they break the rules or the form is already on its way. */
  submit: ({ form, isSaving, refusal }: typeof ModelSchema.Type) => {
    if (isSaving) {
      return { details: Option.none(), form, isSaving, refusal };
    }

    const submitted = validation.submit(
      validation.change(
        validation.reject(form, { key: [] }),
        "name",
        Str.trim(form.values.name)
      )
    );

    const details = validation
      .validate(submitted)
      .value.pipe(Option.flatMap((values) => decode(values)));

    return {
      details,
      form: submitted,
      isSaving: Option.isSome(details),
      refusal: Option.none(),
    };
  },
  typeInto: (
    model: Pick<typeof ModelSchema.Type, "form"> & {
      readonly isKeyEdited: boolean;
    },
    field: typeof FieldSchema.Type,
    text: string
  ) => typeInto(model, { change: validation.change, field, text }),
};

const refusalWords = (i18n: Translator, refusal: typeof RefusalSchema.Type) =>
  Match.value(refusal).pipe(
    Match.when("conflict", () => i18n.text("details.conflict")),
    Match.when("forbidden", () => i18n.text("createFlag.forbidden")),
    Match.when("missing", () => segmentsTexts(i18n).text("members.missing")),
    Match.when("unavailable", () => i18n.text("form.unanswered")),
    Match.exhaustive
  );

/** The button that opens a dialog for a segment, and the dialog. Only a new segment has a field for its key. */
export const SegmentDialog = <M>(
  html: Html.H<M>,
  options: {
    /** What this person and somebody else changed, or nothing if nobody else saved. */
    readonly contested?: Option.Option<
      Parameters<typeof OthersNote<M>>[1]["contested"]
    >;
    readonly formRef?: Renderer.Ref<HTMLFormElement>;
    readonly i18n: Translator;
    readonly model: typeof ModelSchema.Type;
    readonly onChange: (field: typeof FieldSchema.Type, text: string) => M;
    readonly onSubmit: M;
    readonly onToggle: (isOpen: boolean) => M;
    readonly type: "create" | "details";
  }
) => {
  const { contested = Option.none(), i18n, model } = options;
  const { onChange, type } = options;
  const { fields } = validation.validate(model.form);
  const { text } = segmentsTexts(i18n);
  const isNew = type === "create";
  const title = text(`${type}.open`);

  const fieldOf = (field: typeof FieldSchema.Type) => ({
    error: problemOf(fields[field]).pipe(
      Option.map((problem) =>
        problem === "keyTaken"
          ? text("details.keyTaken")
          : i18n.text(`createFlag.${problem}`)
      ),
      Option.getOrUndefined
    ),
    label: i18n.text(`createFlag.${field}`),
    onUpdate: (value: string) => onChange(field, value),
    value: model.form.values[field],
  });

  return Dialog(html, {
    title,
    children: (close) => [
      DialogForm(html, {
        close,
        i18n,
        children: [
          ...(isNew
            ? NameAndKeyFields(html, {
                fieldOf,
                keyHint: i18n.text("createFlag.keyHint"),
              })
            : [
                TextField(html, {
                  ...fieldOf("name"),
                  element: html.input.attrs({
                    autocomplete: "off",
                    required: "",
                  }),
                  key: "name",
                }),
              ]),
          TextAreaField(html, {
            ...fieldOf("description"),
            hint: i18n.text("createFlag.optional"),
            key: "description",
          }),
          !isNew &&
            html.div
              .attr("role", "status")
              .class("empty:hidden")
              .children(
                Option.isSome(contested) &&
                  OthersNote(html, { contested: contested.value, i18n })
              ),
        ],
        formRef: options.formRef,
        isBusy: model.isSaving,
        onSubmit: options.onSubmit,
        problem: model.refusal.pipe(
          Option.map((refusal) => refusalWords(i18n, refusal)),
          Option.getOrUndefined
        ),
        submit: text(`${type}.submit`),
      }),
    ],
    description: isNew ? text("create.lead") : undefined,
    isOpen: model.isOpen,
    onToggle: options.onToggle,
    trigger: (open) =>
      Button(html, { element: open }).children(
        isNew && Icon(html, "plus"),
        title
      ),
  });
};
