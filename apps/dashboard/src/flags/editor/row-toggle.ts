import { Icon } from "@louver/ui/icon";
import { Tag } from "@louver/ui/tag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as View from "effect/ui/View";

import { ruleRow } from "#dashboard/flag-config/rows.ts";
import type { RuleMark } from "#dashboard/flag-config/rule-marks.ts";
import { ConditionLine } from "#dashboard/flags/rules/condition-line.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";
import { namedValues } from "#dashboard/texts/short-list.ts";

import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import { nextButton } from "./next-focus.ts";

/** Whether the row with these `names` shows its fields. */
export const isRowOpen = (open: readonly string[], names: readonly string[]) =>
  Arr.isReadonlyArrayNonEmpty(Arr.intersection(open, names));

/** The sentence of a row, which opens the fields below it. `mark` says what the draft did to it. */
export const RowToggle = <C extends View.Children<typeof EditorMessage.Type>>(
  html: EditorHtml,
  view: EditorView,
  options: {
    readonly children: C;
    readonly mark: Option.Option<RuleMark>;
    /** The names of the row. The first one is also its name for the focus. */
    readonly names: readonly string[];
  }
) => {
  const { i18n, open } = view;
  const { children, mark, names } = options;
  const isOpen = isRowOpen(open, names);

  return nextButton(html, view, names[0] ?? "")
    .attrs({ "aria-expanded": `${isOpen}`, type: "button" })
    .class(
      "-mx-1.5 -my-1 flex w-[calc(100%+0.75rem)] items-start gap-2 rounded-sm px-1.5 py-1 text-start text-pretty wrap-anywhere hover:bg-press pointer-coarse:min-h-11 pointer-coarse:items-center"
    )
    .on("click", EditorMessage.ToggledRow({ names }))
    .children(
      html.span.class("min-w-0 flex-1").children(children),
      Option.match(mark, {
        onNone: () => false,
        onSome: (known) =>
          Tag(html).children(editorTexts(i18n).text(`mark.${known}`)),
      }),
      html.span
        .class(
          "grid h-5 flex-none place-items-center text-soft transition-transform duration-140 ease-out motion-reduce:transition-none [&_svg]:size-4",
          isOpen && "rotate-180"
        )
        .children(Icon(html, "down"))
    );
};

/** The sentence of a rule, which opens its fields. */
export const RuleToggle = (
  html: EditorHtml,
  view: EditorView,
  { conditions, id }: EditorView["config"]["rules"][number]
) =>
  RowToggle(html, view, {
    names: [ruleRow(id)],
    children: [
      ConditionLine(html, {
        conditions,
        i18n: view.i18n,
        limit: namedValues,
        segmentName: view.segmentName,
      }),
    ],
    mark: view.markOf(Option.some(id)),
  });
