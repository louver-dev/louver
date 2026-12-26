import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Html from "effect/ui/html/Html";

import { readTexts } from "../../domain/written-values.ts";
import { ConfigEdit } from "../../flag-config/config-edit.ts";
import { everybodyRow, ruleRow } from "../../flag-config/rows.ts";
import { AddRows } from "../../flags/editor/add-rows.ts";
import type { TargetFormOptions } from "../../flags/editor/add-rows.ts";
import { Suggestions } from "../../flags/editor/editor-panel.ts";
import type { EditorHtml, EditorView } from "../../flags/editor/editor-view.ts";
import { RuleToggle } from "../../flags/editor/row-toggle.ts";
import { ConditionsPart, RemoveRule } from "../../flags/editor/rule-fields.ts";
import { EditorLogic, viewOf } from "../../flags/editor/rules-editor.ts";
import { TargetRows } from "../../flags/editor/target-rows.ts";
import { Outcomes } from "../../flags/rules/outcomes.ts";
import { EverybodyStep } from "../../flags/rules/rules-panel.ts";
import { Step } from "../../flags/rules/step.ts";
import { segmentsTexts } from "../../texts/areas/segments/segments-texts.ts";
import type { Translator } from "../../texts/i18n.ts";
import { MembersFrame } from "./members-frame.ts";

const severalKeys = (i18n: Translator) => {
  const { text } = segmentsTexts(i18n);

  return {
    add: text("members.add"),
    hint: text("members.keyHint"),
    isForSeveral: true,
    keyLabel: text("members.keys"),
    missing: text("members.missingKeys"),
    toEdit: ({ key, kind, variant }) =>
      Option.map(
        Option.liftPredicate(readTexts(key), Arr.isReadonlyArrayNonEmpty),
        (keys) => ConfigEdit.AddedTargets({ keys, kind, variant })
      ),
    variantLabel: text("members.status"),
  } satisfies TargetFormOptions;
};

const Rules = (html: EditorHtml, view: EditorView) => {
  const { config, flag, i18n, open } = view;
  const { offVariant, rules } = config;

  return html.ul.children(
    Arr.map(rules, (rule, index) => {
      const { id, serve } = rule;
      const row = ruleRow(id);

      return Step(html, {
        below: Arr.contains(open, row)
          ? [
              html.div
                .class("grid gap-5")
                .children(
                  ConditionsPart(html, view, rule),
                  html.div.class("-ms-3").children(RemoveRule(html, view, id))
                ),
            ]
          : undefined,
        gets: [Outcomes(html, { flag, i18n, offVariant, serve })],
        getsLabel: segmentsTexts(i18n).text("members.status"),
        key: row,
        sign: [`${index + 1}`],
        who: [RuleToggle(html, view, rule)],
      });
    })
  );
};

/** Changes who belongs to a segment. It takes and emits the same as the editor of a flag. */
export const MembersEditor = Html.component(EditorLogic).make({
  view: (html, model) => {
    const { i18n } = html.reads;
    const view = viewOf({ i18n, model, props: html.props });

    return html.div.class("**:scroll-mt-20 **:scroll-mb-40").children(
      Suggestions(html, view),
      MembersFrame(html, {
        i18n,
        rows: [
          TargetRows(html, view),
          Rules(html, view),
          AddRows(html, view, {
            form: severalKeys(i18n),
            standsInFor: everybodyRow,
          }),
          html.ul.children(EverybodyStep(html, view)),
        ],
      })
    );
  },
});
