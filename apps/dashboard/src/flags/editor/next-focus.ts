import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Mount from "effect/ui/Mount";

import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";

const NextButton = Html.ref("NextButton", "button");
const NextInput = Html.ref("NextInput", "input");

/** The names of the buttons in the editor that can get the focus, next to the rows with their own names. */
export const buttonNames = {
  addCondition: (rule: string) => `add condition ${rule}`,
  addTarget: "add target",
  moveDown: (rule: string) => `move down ${rule}`,
  moveUp: (rule: string) => `move up ${rule}`,
  removeTarget: ({
    key,
    kind,
  }: {
    readonly key: string;
    readonly kind: string;
  }) => `remove target ${kind} ${key}`,
};

const FocusWhenNext = Mount.make(
  "FocusWhenNext",
  { args: { isNext: Schema.Boolean } },
  (field: HTMLElement, { isNext }) =>
    Effect.sync(() => {
      if (isNext) {
        field.focus();
      }

      return Component.noop;
    })
);

/** A button that gets the focus when the control that a person pressed goes away. The update names it in `next` and runs `focusNextButton`. */
export const nextButton = (
  html: EditorHtml,
  { model }: Pick<EditorView, "model">,
  name: string
) => (model.next === name ? html.button.ref(NextButton) : html.button);

/** A plain input for a text of the app. It takes the focus when it appears and `next` names it, and otherwise with `focusNextInput`. A person who leaves it sees its mistake, so the editor has to know its `row`. */
export const nextInput = (
  html: EditorHtml,
  { model }: Pick<EditorView, "model">,
  { field, row }: { readonly field: string; readonly row: string }
) => {
  const isNext = model.next === field;

  return (isNext ? html.input.ref(NextInput) : html.input)
    .attrs({
      autocapitalize: "none",
      autocomplete: "off",
      autocorrect: "off",
      spellcheck: "false",
    })
    .on("blur", EditorMessage.LeftField({ field, row }))
    .onMount(FocusWhenNext({ isNext }));
};

export const focusNextButton = HtmlCommand.focus(
  NextButton,
  () => Component.noop
);

export const focusNextInput = HtmlCommand.focus(
  NextInput,
  () => Component.noop
);
