import * as Bool from "effect/Boolean";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";

import { Button } from "../button.ts";
import { Icon } from "../icon.ts";
import {
  Copy,
  CopyTextsSchema,
  CopyingMessage,
  CopyingSchema,
  announcement,
  expiry,
} from "./copying.ts";

const TextElement = Html.ref("CopyLineText", "input");
const ButtonElement = Html.ref("CopyLineButton", "button");

/**
 * A text in one line with a button that copies it, for a command, an address or a secret.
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
  props: Schema.Struct({
    hint: Schema.optional(Schema.String),
    id: Schema.String,
    label: Schema.String,
    startsFocused: Schema.optional(Schema.Boolean),
    texts: CopyTextsSchema,
    value: Schema.Union([Schema.Redacted(Schema.String), Schema.String]),
  }),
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
    Answered: (state, { outcome }) => {
      const next = state.evolve({ outcome, isRepeat: Bool.not });

      return outcome === "failed"
        ? next.run(
            HtmlCommand.focus(TextElement, () => Component.noop),
            HtmlCommand.select(TextElement, () => Component.noop)
          )
        : next;
    },
    Expired: (state) => state.evolve({ outcome: "none" }),
    Pressed: (state) => {
      const { value } = state.props;

      return state.run(
        Copy.make({ text: Str.isString(value) ? Redacted.make(value) : value })
      );
    },
  },
  view: (html, copying) => {
    const { hint, id, label, texts, value } = html.props;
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
      html.div.class("mt-1.5 flex gap-2").children(
        html.input
          .ref(TextElement)
          .id(id)
          .attrs({
            autocomplete: "off",
            readonly: "",
            spellcheck: "false",
            translate: "no",
            type: "text",
          })
          .class(
            "h-8 w-0 flex-1 rounded-md border border-line bg-sunk px-2.5 font-mono text-sm text-ellipsis pointer-coarse:h-11"
          )
          .prop("value", Str.isString(value) ? value : Redacted.value(value)),
        Button(html, {
          element: html.button.ref(ButtonElement),
          onPress: CopyingMessage.Pressed(),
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
