import { SortableRows } from "@louver/ui/sortable-rows";
import type { SortableNews } from "@louver/ui/sortable-rows";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { ConfigEdit } from "../../flag-config/config-edit.ts";
import { ruleRow } from "../../flag-config/rows.ts";
import { ConditionLine } from "../rules/condition-line.ts";
import { Step, decides } from "../rules/step.ts";
import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import { RowToggle } from "./row-toggle.ts";
import { RuleFields } from "./rule-fields.ts";
import { Shares } from "./shares.ts";

const namedValues = 8;

/** The rules in their order, which a person can change with the pointer or with the keyboard. */
export const RuleRows = (html: EditorHtml, view: EditorView) => {
  const { config, decidingRow, i18n, markOf, open, segmentName } = view;
  const { rules } = config;
  const ids = Arr.map(rules, ({ id }) => id);

  const placeOf = (id: string) =>
    Arr.findFirstIndex(ids, (known) => known === id).pipe(
      Option.match({ onNone: () => "", onSome: (index) => `${index + 1}` })
    );

  return SortableRows(html, {
    announce: ({ count, event, id, place }: SortableNews) =>
      i18n.text(`editor.order.${event}`, {
        place: `${place}`,
        rule: placeOf(id),
        total: `${count}`,
      }),
    handleLabel: (id) =>
      i18n.text("editor.order.handle", { place: placeOf(id) }),
    items: ids,
    key: "rules",
    onMove: ({ from, to }) =>
      EditorMessage.Edited({
        edit: ConfigEdit.MovedRule({ rule: ids[from] ?? "", to }),
      }),
    rows: ({ handle, item }) =>
      Arr.map(rules, (rule, index) => {
        const { conditions, id, serve } = rule;
        const place = `${index + 1}`;
        const row = ruleRow(id);

        return Step(html, {
          below: Arr.contains(open, row)
            ? [RuleFields(html, view, { index, rule })]
            : undefined,
          decides: decides(i18n, decidingRow, [row]),
          element: item(id),
          gets: [Shares(html, view, { row, serve, place: Option.some(id) })],
          getsLabel: i18n.text("rules.serves", { place }),
          key: row,
          sign: [handle(id, place)],
          who: [
            RowToggle(html, view, {
              names: [row],
              children: [
                ConditionLine(html, {
                  conditions,
                  i18n,
                  segmentName,
                  limit: namedValues,
                }),
              ],
              mark: markOf(Option.some(id)),
            }),
          ],
        });
      }),
  });
};
