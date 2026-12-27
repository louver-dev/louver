import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { focusInvalid } from "@louver/ui/form";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import * as UiStruct from "effect/ui/UiStruct";

import { Texts } from "../../texts/i18n.ts";
import { RunCreateSegment } from "./run-create-segment.ts";
import { SegmentDialog, SegmentForm } from "./segment-form.ts";

const Events = UiSchema.TaggedEnum({ Created: { key: EntityKeySchema } });

const Message = UiSchema.TaggedEnum({
  Changed: { field: SegmentForm.FieldSchema, text: Schema.String },
  Created: { key: EntityKeySchema },
  FoundKeyTaken: {},
  Refused: { refusal: SegmentForm.RefusalSchema },
  Submitted: {},
  Toggled: { isOpen: Schema.Boolean },
});

const FormElement = Html.ref("NewSegmentForm", "form");

const start = {
  ...SegmentForm.open({ description: "", key: "", name: "" }),
  isKeyEdited: false,
};

const NewSegmentNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    ...SegmentForm.ModelSchema.fields,
    isKeyEdited: Schema.Boolean,
  }),
  name: "NewSegment",
  props: Schema.Struct({ projectId: ProjectIdSchema }),
  reads: { i18n: Texts },
  restore: (model) => UiStruct.evolve(model, { isSaving: false }),
}).make({
  init: () => start,
  update: {
    Changed: (state, { field, text }) =>
      state.model.isSaving
        ? state.model
        : state.evolve(SegmentForm.typeInto(state.model, field, text)),
    Created: (state, { key }) => {
      const next = state.set(start);

      return state.model.isOpen ? next.emit(Events.Created({ key })) : next;
    },
    FoundKeyTaken: (state) =>
      state
        .evolve({ form: SegmentForm.refuseKey, isSaving: false })
        .run(focusInvalid(FormElement)),
    Refused: (state, { refusal }) =>
      state.evolve({ isSaving: false, refusal: Option.some(refusal) }),
    Submitted: (state) => {
      const { projectId } = state.props;
      const { details, ...submitted } = SegmentForm.submit(state.model);

      const commands = details.pipe(
        Option.toArray,
        Arr.map((values) =>
          RunCreateSegment.make({ ...values, projectId }).pipe(
            Command.match({
              onFailure: (error) =>
                Predicate.isTagged(error, "KeyTaken")
                  ? Message.FoundKeyTaken()
                  : Message.Refused({ refusal: SegmentForm.refusal(error) }),
              onSuccess: ({ key }) => Message.Created({ key }),
            })
          )
        )
      );

      return state.evolve(submitted).run(...commands);
    },
    Toggled: (state, { isOpen }) =>
      state.model.isSaving
        ? state.evolve({ isOpen })
        : state.set({ ...start, isOpen }),
  },
  view: (html, model) =>
    SegmentDialog(html, {
      model,
      formRef: FormElement,
      i18n: html.reads.i18n,
      onChange: (field, text) => Message.Changed({ field, text }),
      onSubmit: Message.Submitted(),
      onToggle: (isOpen) => Message.Toggled({ isOpen }),
      type: "create",
    }),
});

/** The button that opens the form for a new segment. `Created` has its key, unless the person closed the form before. */
export const NewSegment = NewSegmentNoDeps.pipe(
  Component.provide(RunCreateSegment.live)
);
