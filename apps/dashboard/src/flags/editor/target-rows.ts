import { IconButton } from "@louver/ui/button";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { ConfigEdit } from "../../flag-config/config-edit.ts";
import { Outcomes } from "../rules/outcomes.ts";
import { Step, decides, targetRow } from "../rules/step.ts";
import { TargetLine } from "../rules/target-line.ts";
import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import { RowToggle } from "./row-toggle.ts";

/** The people and things with a variant of their own, each of which can be taken away. */
export const TargetRows = (html: EditorHtml, view: EditorView) => {
  const { config, decidingRow, flag, i18n, open } = view;
  const { offVariant, targets } = config;

  return html.ul.children(
    Arr.map(targets, ({ keys, kind, variant }) => {
      const row = targetRow({ kind, variant });

      return Step(html, {
        below: Arr.contains(open, row)
          ? [
              html.ul.class("flex flex-wrap gap-1.5").children(
                Arr.map(keys, (key) =>
                  html.li
                    .key(key)
                    .class(
                      "inline-flex max-w-full items-center gap-0.5 rounded-md border border-edge bg-panel ps-2.5"
                    )
                    .children(
                      html.bdi.class("min-w-0 wrap-anywhere").children(key),
                      IconButton(html, {
                        icon: "close",
                        label: i18n.text("editor.removeTarget", { key }),
                        onPress: EditorMessage.Edited({
                          edit: ConfigEdit.RemovedTarget({ key, kind }),
                        }),
                      })
                    )
                )
              ),
            ]
          : undefined,
        decides: decides(i18n, decidingRow, row),
        gets: [
          Outcomes(html, {
            flag,
            i18n,
            offVariant,
            serve: { type: "variant", variant },
          }),
        ],
        getsLabel: i18n.text("rules.gets"),
        key: row,
        sign: [Icon(html, kind === "user" ? "person" : "segment")],
        who: [
          RowToggle(html, view, {
            children: [TargetLine(html, { i18n, keys, kind })],
            mark: Option.none(),
            row,
          }),
        ],
      });
    })
  );
};
