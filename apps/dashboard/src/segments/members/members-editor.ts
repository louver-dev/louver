import * as Arr from "effect/Array";
import * as Html from "effect/ui/html/Html";

import { everybodyRow, ruleRow } from "#dashboard/flag-config/rows.ts";
import { AddRows } from "#dashboard/flags/editor/add-rows.ts";
import type { TargetFormOptions } from "#dashboard/flags/editor/add-rows.ts";
import { EditorFrame } from "#dashboard/flags/editor/editor-panel.ts";
import { viewOf } from "#dashboard/flags/editor/editor-view.ts";
import type {
  EditorHtml,
  EditorView,
} from "#dashboard/flags/editor/editor-view.ts";
import { RuleToggle } from "#dashboard/flags/editor/row-toggle.ts";
import {
  ConditionsPart,
  RemoveRule,
} from "#dashboard/flags/editor/rule-fields.ts";
import { EditorLogic } from "#dashboard/flags/editor/rules-editor.ts";
import { TargetRows } from "#dashboard/flags/editor/target-rows.ts";
import { Outcomes } from "#dashboard/flags/rules/outcomes.ts";
import { EverybodyStep } from "#dashboard/flags/rules/rules-panel.ts";
import { Step } from "#dashboard/flags/rules/step.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { MembersFrame } from "./members-frame.ts";

const memberForm = (i18n: Translator) => {
  const { text } = segmentsTexts(i18n);

  return {
    add: text("members.add"),
    hint: text("members.keyHint"),
    keyLabel: text("members.keys"),
    missing: text("members.missingKeys"),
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

    const view = viewOf({
      ...html.reads,
      model,
      props: html.props,
      queries: html.queries,
    });

    return EditorFrame(html, view, [
      MembersFrame(html, {
        i18n,
        rows: [
          TargetRows(html, view),
          Rules(html, view),
          AddRows(html, view, {
            form: memberForm(i18n),
            standsInFor: everybodyRow,
          }),
          html.ul.children(EverybodyStep(html, view)),
        ],
      }),
    ]);
  },
});
