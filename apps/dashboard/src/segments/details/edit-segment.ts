import { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import * as UiStruct from "effect/ui/UiStruct";

import {
  changedParts,
  rebaseParts,
  sentParts,
} from "#dashboard/components/form/rebase-parts.ts";
import { SayUnsaved } from "#dashboard/session/take-back.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { RunUpdateSegment } from "./run-update-segment.ts";
import { SegmentDialog, SegmentForm } from "./segment-form.ts";

const PartSchema = Schema.Literals(["name", "description"]);

const PartsSchema = Schema.Struct({
  description: Schema.String,
  name: Schema.String,
});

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
  sent: Schema.Option(
    Schema.Struct({ parts: Schema.Array(PartSchema), values: PartsSchema })
  ),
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

const pickParts = ({ description, name }: typeof PartsSchema.Type) => ({
  description,
  name: Str.trim(name),
});

const catchUp = (
  model: typeof ModelSchema.Type,
  now: typeof ProjectSegmentSchema.Type
) => {
  const { hasArrived, hasNews, isSaved, ...rebased } = rebaseParts(
    PartSchema.literals,
    {
      base: pickParts(model.base),
      form: pickParts(model.form.values),
      sent: model.sent,
      server: pickParts(now),
    }
  );

  const contested = Arr.union(
    Option.getOrElse(model.contested, () => []),
    rebased.contested
  );

  return {
    isSaved,
    model: {
      ...model,
      base: now,
      contested: hasNews ? Option.some(contested) : model.contested,
      form: Arr.reduce(rebased.untouched, model.form, (form, part) =>
        SegmentForm.change(form, part, now[part])
      ),
      refusal: Option.none(),
      sent: Option.map(model.sent, (sent) =>
        hasArrived ? { ...sent, parts: [] } : sent
      ),
    },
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
      const { base, isOpen, isSaving } = state.model;

      if (!isOpen || segment.revision <= base.revision) {
        return state.model;
      }

      const { isSaved, model } = catchUp(state.model, segment);

      return state.set({
        ...model,
        isOpen: isSaving || !isSaved,
      });
    },
    ChangedField: (state, { field, text }) =>
      state.model.isSaving
        ? state.model
        : state.evolve({ form: SegmentForm.change(field, text) }),
    FailedRunUpdateSegment: (state, { refusal }) => {
      const { base, isOpen } = state.model;
      const now = newest(state.props.segment, base);
      const { isSaved } = catchUp(state.model, now);

      if (isSaved || !isOpen) {
        const closed = state.set(start(now));

        return isSaved ? closed : closed.run(SayUnsaved.make());
      }

      return state.evolve({
        isSaving: false,
        refusal: Option.some(refusal),
      });
    },
    SubmittedForm: (state) => {
      const { base, sent } = state.model;
      const { details, ...submitted } = SegmentForm.submit(state.model);
      const values = pickParts(submitted.form.values);

      const commands = details.pipe(
        Option.toArray,
        Arr.map((submittedDetails) =>
          RunUpdateSegment.make({
            ...Struct.omit(submittedDetails, ["key"]),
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
          sent: Option.isSome(details)
            ? Option.some({
                values,
                parts: sentParts(PartSchema.literals, {
                  base: pickParts(base),
                  earlier: sent,
                  form: values,
                }),
              })
            : sent,
        })
        .run(...commands);
    },
    SucceededRunUpdateSegment: (state, { segment }) =>
      state.set(start(newest(segment, state.model.base))),
    Toggled: (state, { isOpen }) => {
      const { base, isSaving } = state.model;
      const now = newest(state.props.segment, base);

      return state.set({
        ...(isSaving ? catchUp(state.model, now).model : start(now)),
        isOpen,
      });
    },
  },
  view: (html, model) => {
    const { base, contested, form } = model;
    const { i18n } = html.reads;

    return SegmentDialog(html, {
      i18n,
      model,
      contested: Option.map(contested, (parts) =>
        Arr.map(changedParts(parts, pickParts(form.values), base), (part) => ({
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
