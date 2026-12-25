import { IconButton } from "@louver/ui/button";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { wordsOf } from "../../flag-config/drafts/owner.ts";
import { targetNames } from "../../flag-config/rows.ts";
import { editorTexts } from "../../texts/areas/editor/editor-texts.ts";
import { Outcomes } from "../rules/outcomes.ts";
import { Step, decides } from "../rules/step.ts";
import { TargetLine } from "../rules/target-line.ts";
import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import { buttonNames, nextButton } from "./next-focus.ts";
import { RowToggle, isRowOpen } from "./row-toggle.ts";

/** The people and things with a variant of their own, each of which can be taken away. */
export const TargetRows = (html: EditorHtml, view: EditorView) => {
  const { config, decidingRow, flag, i18n, open } = view;
  const { offVariant, targets } = config;

  return html.ul.children(
    Arr.map(targets, (target) => {
      const { keys, kind, variant } = target;
      const names = targetNames(target);

      return Step(html, {
        below: isRowOpen(open, names)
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
                        element: nextButton(
                          html,
                          view,
                          buttonNames.removeTarget({ key, kind })
                        ),
                        icon: "close",
                        label: editorTexts(i18n).text("removeTarget", { key }),
                        onPress: EditorMessage.PressedRemoveTarget({
                          key,
                          kind,
                        }),
                      })
                    )
                )
              ),
            ]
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
        key: names[0] ?? "",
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
