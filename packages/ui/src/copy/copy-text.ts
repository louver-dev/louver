import * as Bool from "effect/Boolean";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as KitButton from "effect/ui/kit/Button";

import { Icon } from "#ui/icon.ts";

import {
  Copy,
  CopyTextsSchema,
  CopyingMessage,
  CopyingSchema,
  announcement,
  expiry,
} from "./copying.ts";

/**
 * A short text that a press copies, such as a key in a line of details. Screen readers read
 * `texts.copy` before it and announce every copy. If the browser does not allow the copy, the
 * button says `texts.failed`, and the text stays there to select.
 */
export const CopyText = Html.component({
  message: CopyingMessage,
  model: CopyingSchema,
  name: "CopyText",
  props: Schema.Struct({
    texts: CopyTextsSchema,
    value: Schema.String,
  }),
  restore: false,
}).make({
  init: () => ({ isRepeat: false, outcome: "none" }),
  onPropsChange: ({ value }, previous) =>
    value === previous.value ? undefined : CopyingMessage.ExpiredConfirmation(),
  subscriptions: ({ model }) => expiry(model),
  update: {
    CompletedCopy: (state, { outcome, text }) =>
      Redacted.value(text) === state.props.value
        ? state.evolve({ isRepeat: Bool.not, outcome })
        : state.model,
    ExpiredConfirmation: (state) => state.evolve({ outcome: "none" }),
    PressedCopy: (state) =>
      state.run(Copy.make({ text: Redacted.make(state.props.value) })),
  },
  view: (html, copying) => {
    const { texts, value } = html.props;
    const { outcome } = copying;
    const isCopied = outcome === "copied";

    return html.span
      .class("inline-flex max-w-full flex-wrap items-center gap-x-2")
      .children(
        KitButton.Button(html, { onPress: CopyingMessage.PressedCopy() })
          .attr("title", texts.copy)
          .class(
            "inline-flex min-h-6 max-w-full items-center gap-1 rounded-sm text-start text-ink wrap-anywhere pointer-coarse:min-h-11 [&_svg]:size-4 [&_svg]:text-soft hover:[&_svg]:text-ink"
          )
          .children(
            html.span.class("sr-only").children(`${texts.copy}: `),
            html.span
              .attr("translate", "no")
              .class("min-w-0 select-text")
              .children(value),
            Icon(html, isCopied ? "check" : "copy")
          ),
        html.span
          .attr("role", "status")
          .class(outcome === "failed" ? "text-danger" : "sr-only")
          .children(announcement(copying, texts))
      );
  },
});
