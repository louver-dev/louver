import * as Bool from "effect/Boolean";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import type * as Renderer from "effect/ui/Renderer";

import { Button } from "#ui/button.ts";
import { Icon } from "#ui/icon.ts";

import {
  Copy,
  CopyTextsSchema,
  CopyingMessage,
  CopyingSchema,
  announcement,
  expiry,
} from "./copying.ts";

const TextElement = Html.ref("CopyLineText", "input");
const LinesElement = Html.ref("CopyLineLines", "textarea");
const ButtonElement = Html.ref("CopyLineButton", "button");

const PropsSchema = Schema.Struct({
  hint: Schema.optional(Schema.String),
  id: Schema.String,
  label: Schema.String,
  startsFocused: Schema.optional(Schema.Boolean),
  texts: CopyTextsSchema,
  value: Schema.Union([Schema.Redacted(Schema.String), Schema.String]),
});

const plain = ({ value }: typeof PropsSchema.Type) =>
  Str.isString(value) ? value : Redacted.value(value);

const linesOf = (props: typeof PropsSchema.Type) =>
  Str.split(plain(props), "\n").length;

const selectAll = <Field extends HTMLInputElement | HTMLTextAreaElement>(
  field: Renderer.Ref<Field>
) =>
  [
    HtmlCommand.focus(field, () => Component.noop),
    HtmlCommand.select(field, () => Component.noop),
  ] as const;

const attributes = {
  autocomplete: "off",
  readonly: "",
  spellcheck: "false",
  translate: "no",
} as const;

const look =
  "w-0 flex-1 rounded-md border border-line bg-sunk px-2.5 font-mono text-sm";

/**
 * A text in one line with a button that copies it, for a command, an address or a secret. A text
 * with line breaks, such as a list of codes, shows all its lines.
 *
 * `id` is the id of the text, so it has to be unique on the page. Pass a secret as `Redacted`.
 * With `startsFocused` the button takes the focus when the line appears, and screen readers read
 * `hint` with it. If the browser does not allow the copy, the line says `texts.failed` and selects
 * the text. Screen readers announce every copy, also the second one in a row.
 */
export const CopyLine = Html.component({
  message: CopyingMessage,
  model: CopyingSchema,
  name: "CopyLine",
  props: PropsSchema,
  restore: false,
}).make({
  init: (state) => {
    const start = state.set({ isRepeat: false, outcome: "none" });

    return state.props.startsFocused === true
      ? start.run(HtmlCommand.focus(ButtonElement, () => Component.noop))
      : start;
  },
  subscriptions: ({ model }) => expiry(model),
  update: {
    CompletedCopy: (state, { outcome }) => {
      const next = state.evolve({ outcome, isRepeat: Bool.not });

      if (outcome !== "failed") {
        return next;
      }

      return linesOf(state.props) > 1
        ? next.run(...selectAll(LinesElement))
        : next.run(...selectAll(TextElement));
    },
    ExpiredConfirmation: (state) => state.evolve({ outcome: "none" }),
    PressedCopy: (state) => {
      const text = Redacted.make(plain(state.props));

      return state.run(Copy.make({ text }));
    },
  },
  view: (html, copying) => {
    const { hint, id, label, texts } = html.props;
    const lines = linesOf(html.props);
    const { outcome } = copying;
    const isCopied = outcome === "copied";

    const face = (isShown: boolean, icon: "check" | "copy", text: string) =>
      html.span
        .attr("aria-hidden", "true")
        .class(
          "col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5",
          !isShown && "invisible"
        )
        .children(Icon(html, icon), text);

    return html.div.children(
      html.label.attr("for", id).class("font-semibold").children(label),
      html.div.class("mt-1.5 flex items-start gap-2").children(
        lines > 1
          ? html.textarea
              .ref(LinesElement)
              .id(id)
              .attrs({ ...attributes, rows: `${lines}` })
              .class(look, "resize-none py-2")
              .prop("value", plain(html.props))
          : html.input
              .ref(TextElement)
              .id(id)
              .attrs({ ...attributes, type: "text" })
              .class(look, "h-8 text-ellipsis pointer-coarse:h-11")
              .prop("value", plain(html.props)),
        Button(html, {
          element: html.button.ref(ButtonElement),
          onPress: CopyingMessage.PressedCopy(),
        })
          .attr(
            "aria-describedby",
            hint === undefined ? undefined : `${id}-hint`
          )
          .children(
            html.span
              .class("grid")
              .children(
                face(!isCopied, "copy", texts.copy),
                face(isCopied, "check", texts.copied)
              ),
            html.span.class("sr-only").children(`${texts.copy}: ${label}`)
          )
      ),
      hint !== undefined &&
        html.p
          .id(`${id}-hint`)
          .class("mt-1.5 text-pretty text-soft")
          .children(hint),
      html.p
        .attr("role", "status")
        .class(outcome === "failed" ? "mt-1.5 text-sm text-danger" : "sr-only")
        .children(announcement(copying, texts))
    );
  },
});
