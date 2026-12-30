import { Dialog } from "@louver/ui/dialog";
import { TextField } from "@louver/ui/field";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { Texts } from "#dashboard/texts/i18n.ts";

import { DialogForm } from "./dialog-form.ts";

const Events = UiSchema.TaggedEnum({ Confirmed: {}, RequestedClose: {} });

const Message = UiSchema.TaggedEnum({
  RequestedClose: {},
  SubmittedKey: {},
  TypedKey: { text: Schema.String },
});

const start = () => ({ hasTried: false, typed: "" });

/**
 * Asks for a key before something goes away for good and takes other things with it. `Confirmed`
 * comes only with the right key. The `note` stands below the `lead`, for what makes this one special.
 *
 * Leave it open while the change runs, and pass `problem` if it fails.
 */
export const KeyQuestion = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({ hasTried: Schema.Boolean, typed: Schema.String }),
  name: "KeyQuestion",
  props: Schema.Struct({
    confirm: Schema.String,
    isBusy: Schema.Boolean,
    isOpen: Schema.Boolean,
    /** Asks for the key, and names it. */
    label: Schema.String,
    lead: Schema.String,
    problem: Schema.optional(Schema.String),
    title: Schema.String,
    wanted: Schema.String,
    /** Says that the text is not the key. */
    wrong: Schema.String,
  }),
  reads: { i18n: Texts },
  restore: false,
  slots: ["note"],
}).make({
  init: start,
  update: {
    RequestedClose: (state) => state.set(start()).emit(Events.RequestedClose()),
    SubmittedKey: (state) => {
      const next = state.evolve({ hasTried: true });

      return Str.trim(state.model.typed) === state.props.wanted
        ? next.emit(Events.Confirmed())
        : next;
    },
    TypedKey: (state, { text }) =>
      state.evolve({ hasTried: false, typed: text }),
  },
  view: (html, { hasTried, typed }) => {
    const { isOpen, lead, title, wanted, ...props } = html.props;
    const isWrong = hasTried && Str.trim(typed) !== wanted;

    return Dialog(html, {
      isOpen,
      title,
      children: (close) => [
        html.slots.note,
        DialogForm(html, {
          close,
          children: [
            TextField(html, {
              element: html.input
                .attrs({
                  autocapitalize: "none",
                  autocomplete: "off",
                  autocorrect: "off",
                  spellcheck: "false",
                })
                .class("font-mono"),
              error: isWrong ? props.wrong : undefined,
              key: "wanted-key",
              label: props.label,
              onUpdate: (text) => Message.TypedKey({ text }),
              value: typed,
            }),
          ],
          i18n: html.reads.i18n,
          isBusy: props.isBusy,
          isDanger: true,
          onSubmit: Message.SubmittedKey(),
          problem: props.problem,
          submit: props.confirm,
        }),
      ],
      description: lead,
      onToggle: () => Message.RequestedClose(),
    });
  },
});
