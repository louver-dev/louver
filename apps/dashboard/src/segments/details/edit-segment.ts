import { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import * as UiStruct from "effect/ui/UiStruct";

import { rebaseParts } from "#dashboard/components/form/rebase-parts.ts";
import { SayUnsaved } from "#dashboard/session/take-back.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { RunUpdateSegment } from "./run-update-segment.ts";
import { SegmentDialog, SegmentForm } from "./segment-form.ts";

const PartSchema = Schema.Literals(["name", "description"]);

const Message = UiSchema.TaggedEnum({
  ArrivedRevision: {},
  ChangedField: { field: SegmentForm.FieldSchema, text: Schema.String },
  FailedRunUpdateSegment: { refusal: SegmentForm.RefusalSchema },
  SubmittedForm: {},
  SucceededRunUpdateSegment: { segment: ProjectSegmentSchema },
  Toggled: { isOpen: Schema.Boolean },
});

const ModelSchema = Schema.Struct({
  ...SegmentForm.ModelSchema.fields,
  base: ProjectSegmentSchema,
  contested: PartSchema.pipe(Schema.Array, Schema.Option),
  sent: Schema.Option(SegmentForm.ModelSchema.fields.form),
});

const start = (base: typeof ProjectSegmentSchema.Type) => ({
  ...SegmentForm.open(base),
  base,
  contested: Option.none(),
  sent: Option.none(),
});

const newest = (
  left: typeof ProjectSegmentSchema.Type,
  right: typeof ProjectSegmentSchema.Type
) => (left.revision > right.revision ? left : right);

const pickParts = ({
  description,
  name,
}: Readonly<Record<typeof PartSchema.Type, string>>) => ({
  description,
  name,
});

const catchUp = (
  model: typeof ModelSchema.Type,
  now: typeof ProjectSegmentSchema.Type
) => {
  const { hasNews, isSaved, ...rebased } = rebaseParts(PartSchema.literals, {
    known: [
      pickParts(model.base),
      ...model.sent.pipe(
        Option.map(({ values }) => pickParts(values)),
        Option.toArray
      ),
    ],
    mine: pickParts(model.form.values),
    now: pickParts(now),
  });

  const contested = Arr.union(
    Option.getOrElse(model.contested, () => []),
    rebased.contested
  );

  return {
    ...model,
    base: now,
    contested: hasNews ? Option.some(contested) : model.contested,
    form: Arr.reduce(rebased.untouched, model.form, (form, part) =>
      SegmentForm.change(form, part, now[part])
    ),
    isOpen: model.isSaving || !isSaved || Option.isNone(model.sent),
    refusal: Option.none(),
  };
};

const EditSegmentNoDeps = Html.component({
  message: Message,
  model: ModelSchema,
  name: "EditSegment",
  props: Schema.Struct({ segment: ProjectSegmentSchema }),
  reads: { i18n: Texts },
  restore: (model) => UiStruct.evolve(model, { isSaving: false }),
}).make({
  init: ({ props }) => start(props.segment),
  onPropsChange: ({ segment }, previous) =>
    segment.revision === previous.segment.revision
      ? undefined
      : Message.ArrivedRevision(),
  update: {
    ArrivedRevision: (state) => {
      const { segment } = state.props;
      const { base, isOpen } = state.model;

      return isOpen && segment.revision > base.revision
        ? state.set(catchUp(state.model, segment))
        : state.model;
    },
    ChangedField: (state, { field, text }) =>
      state.model.isSaving
        ? state.model
        : state.evolve({ form: SegmentForm.change(field, text) }),
    FailedRunUpdateSegment: (state, { refusal }) =>
      state.model.isOpen
        ? state.evolve({
            isSaving: false,
            refusal: Option.some(refusal),
            sent: refusal === "unavailable" ? state.model.sent : Option.none(),
          })
        : state.set(start(state.model.base)).run(SayUnsaved.make()),
    SubmittedForm: (state) => {
      const { base, sent } = state.model;
      const { details, ...submitted } = SegmentForm.submit(state.model);

      const commands = details.pipe(
        Option.toArray,
        Arr.map((values) =>
          RunUpdateSegment.make({
            ...Struct.omit(values, ["key"]),
            expectedRevision: base.revision,
            projectId: base.projectId,
            segmentId: base.id,
          }).pipe(
            Command.match({
              onFailure: (error) =>
                Message.FailedRunUpdateSegment({
                  refusal: SegmentForm.refusal(error),
                }),
              onSuccess: (segment) =>
                Message.SucceededRunUpdateSegment({ segment }),
            })
          )
        )
      );

      return state
        .evolve({
          ...submitted,
          sent: Option.isSome(details) ? Option.some(submitted.form) : sent,
        })
        .run(...commands);
    },
    SucceededRunUpdateSegment: (state, { segment }) =>
      state.set(start(newest(segment, state.model.base))),
    Toggled: (state, { isOpen }) =>
      state.model.isSaving
        ? state.evolve({ isOpen })
        : state.set({
            ...start(newest(state.props.segment, state.model.base)),
            isOpen,
          }),
  },
  view: (html, model) => {
    const { base, contested } = model;
    const { i18n } = html.reads;

    return SegmentDialog(html, {
      i18n,
      model,
      contested: Option.map(
        contested,
        Arr.map((part) => ({
          label: i18n.text(`details.part.${part}`),
          now: Option.some(base[part]),
        }))
      ),
      onChange: (field, text) => Message.ChangedField({ field, text }),
      onSubmit: Message.SubmittedForm(),
      onToggle: (isOpen) => Message.Toggled({ isOpen }),
      type: "details",
    });
  },
});

/**
 * The button that opens the form for the name and the description of `segment`. When somebody else
 * saves meanwhile, the form keeps what the person changed, takes over the rest, and says so.
 */
export const EditSegment = EditSegmentNoDeps.pipe(
  Component.provide(RunUpdateSegment.live)
);
