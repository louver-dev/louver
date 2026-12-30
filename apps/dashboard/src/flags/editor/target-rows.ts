import type { KeyList } from "@louver/core/ruleset/segment";
import { Button, IconButton } from "@louver/ui/button";
import { Icon } from "@louver/ui/icon";
import { SearchField } from "@louver/ui/search-field";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";

import { wordsOf } from "#dashboard/flag-config/drafts/owner.ts";
import { targetNames } from "#dashboard/flag-config/rows.ts";
import { listedKeys } from "#dashboard/flag-config/targets/listed-keys.ts";
import { Outcomes } from "#dashboard/flags/rules/outcomes.ts";
import { Step, decides } from "#dashboard/flags/rules/step.ts";
import { TargetLine } from "#dashboard/flags/rules/target-line.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";

import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import {
  buttonNames,
  nextButton,
  nextField,
  searchField,
} from "./next-focus.ts";
import { RowToggle, isRowOpen } from "./row-toggle.ts";

const Keys = (
  html: EditorHtml,
  view: EditorView,
  { row, target }: { readonly row: string; readonly target: KeyList }
) => {
  const { i18n, model } = view;
  const { keys, kind } = target;
  const { text } = editorTexts(i18n);
  const look = Option.getOrUndefined(Rec.get(model.keySearches, row));
  const { found, isLong, isSearch, shown } = listedKeys(keys, look);
  const next = found[shown.length];

  const count = isSearch
    ? text("keys.found", { count: found.length })
    : text("keys.shown", {
        count: keys.length,
        shown: i18n.number(shown.length),
      });

  return html.div.class("grid justify-items-start gap-3").children(
    isLong &&
      html.div
        .class("flex w-full flex-wrap items-center gap-x-4 gap-y-2")
        .children(
          html.search.class("max-w-85 min-w-45 flex-1").children(
            SearchField(html, {
              clear: {
                label: i18n.text("flags.searchClear"),
                onPress: EditorMessage.ClearedKeySearch({ row }),
              },
              element: nextField(html, view, {
                field: searchField(row),
                row,
              }).input.attr("enterkeyhint", "search"),
              label: text("keys.search"),
              onUpdate: (query) => EditorMessage.SearchedKeys({ query, row }),
              value: look?.query ?? "",
            })
          ),
          html.p
            .attr("role", "status")
            .class("text-soft tabular-nums")
            .children(found.length === 0 ? text("keys.none") : count)
        ),
    html.ul.class("flex flex-wrap gap-1.5").children(
      Arr.map(shown, (key) =>
        html.li
          .key(key)
          .class(
            "inline-flex max-w-full items-center gap-0.5 rounded-md border border-edge bg-panel ps-2.5"
          )
          .children(
            html.bdi.class("min-w-0 wrap-anywhere").children(key),
            IconButton(html, {
              element: nextButton(
                html,
                view,
                buttonNames.removeTarget({ key, kind })
              ),
              icon: "close",
              label: text("removeTarget", { key }),
              onPress: EditorMessage.PressedRemoveTarget({ key, kind }),
            })
          )
      )
    ),
    next !== undefined &&
      Button(html, {
        onPress: EditorMessage.PressedMoreKeys({
          next: buttonNames.removeTarget({ key: next, kind }),
          row,
        }),
      }).children(text("keys.more"))
  );
};

/** The people and things with a variant of their own, each of which can be taken away. */
export const TargetRows = (html: EditorHtml, view: EditorView) => {
  const { config, decidingRow, flag, i18n, open } = view;
  const { offVariant, targets } = config;

  return html.ul.children(
    Arr.map(targets, (target) => {
      const { kind, variant } = target;
      const names = targetNames(target);
      const row = names[0] ?? "";

      return Step(html, {
        below: isRowOpen(open, names)
          ? [Keys(html, view, { row, target })]
          : undefined,
        decides: decides(i18n, decidingRow, names),
        gets: [
          Outcomes(html, {
            flag,
            i18n,
            offVariant,
            serve: { type: "variant", variant },
          }),
        ],
        getsLabel: wordsOf(i18n, flag).gets,
        key: row,
        sign: [Icon(html, kind === "user" ? "person" : "segment")],
        who: [
          RowToggle(html, view, {
            names,
            children: [TargetLine(html, { i18n, target })],
            mark: Option.none(),
          }),
        ],
      });
    })
  );
};
