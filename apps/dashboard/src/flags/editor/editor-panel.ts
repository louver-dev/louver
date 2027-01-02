import { SelectField } from "@louver/ui/field";
import { Switch } from "@louver/ui/switch";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as View from "effect/ui/View";

import { WhenChanged } from "#dashboard/components/page-state/when-changed.ts";
import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { everybodyRow } from "#dashboard/flag-config/rows.ts";
import { everybodyText } from "#dashboard/flags/condition-words.ts";
import { RulesFrame } from "#dashboard/flags/rules/rules-frame.ts";
import { Step, decides } from "#dashboard/flags/rules/step.ts";
import { variantItems } from "#dashboard/flags/variant-words.ts";
import { KeptCurrent } from "#dashboard/projects/components/kept-current.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";

import { AddRows, exceptionForm } from "./add-rows.ts";
import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import { RowToggle } from "./row-toggle.ts";
import { RuleRows } from "./rule-rows.ts";
import { ServeFields } from "./serve-fields.ts";
import { Shares } from "./shares.ts";
import { TargetRows } from "./target-rows.ts";

const edited = (edit: typeof ConfigEdit.Type) =>
  EditorMessage.EditedConfig({ edit });

const Kinds = (html: EditorHtml, { config, known, used }: EditorView) => {
  const { fallthrough, rules, targets } = config;

  const kinds = Arr.dedupe([
    "user",
    ...Arr.map(targets, ({ kind }) => kind),
    ...Arr.flatMap(rules, ({ conditions }) =>
      Arr.flatMap(conditions, (condition) =>
        condition.type === "attribute" ? [condition.kind] : []
      )
    ),
    ...Arr.flatMap([...rules, { serve: fallthrough }], ({ serve }) =>
      serve.type === "rollout" ? [serve.kind] : []
    ),
    ...Arr.map([...known, ...used], ({ kind }) => kind),
  ]);

  return html.datalist
    .id("known-kinds")
    .children(
      Arr.map(kinds, (kind) => html.option.key(kind).attr("value", kind))
    );
};

const Everybody = (html: EditorHtml, view: EditorView) => {
  const { config, decidingRow, i18n, markOf, open } = view;
  const { fallthrough: serve } = config;
  const text = everybodyText(i18n, config);
  const place = Option.none<string>();
  const row = everybodyRow;

  return html.ul.children(
    Step(html, {
      below: Arr.contains(open, row)
        ? [ServeFields(html, view, { place, row, serve })]
        : undefined,
      decides: decides(i18n, decidingRow, [row]),
      gets: [Shares(html, view, { place, row, serve })],
      getsLabel: text,
      key: row,
      sign: [],
      who: [
        RowToggle(html, view, {
          names: [row],
          children: [html.b.class("font-bold").children(text)],
          mark: markOf(place),
        }),
      ],
    })
  );
};

/** Holds the `panel` of an editor, and what its fields and its focus need. */
export const EditorFrame = <C extends View.Children<typeof EditorMessage.Type>>(
  html: EditorHtml,
  view: EditorView,
  panel: C
) =>
  html.div.class("**:scroll-mt-20 **:scroll-mb-40").children(
    WhenChanged(html, {
      onEmit: { ChangedValue: () => EditorMessage.AskedToComplete() },
      props: { value: view.asks },
    }),
    KeptCurrent(html, {
      newest: view.answers.version,
      onOutdated: EditorMessage.FoundOldAttributes(),
      shown: view.answers.attributes,
    }),
    Kinds(html, view),
    panel
  );

/** The list of rules with everything in it to change. */
export const EditorPanel = (html: EditorHtml, view: EditorView) => {
  const { config, flag, i18n } = view;

  return EditorFrame(html, view, [
    RulesFrame(html, {
      config,
      flag,
      i18n,
      off: [
        html.div.class("w-full max-w-56").children(
          SelectField(html, {
            isLabelHidden: true,
            items: variantItems(i18n, flag),
            key: "off-variant",
            label: i18n.text("rules.whenOff"),
            onPick: (variant) =>
              edited(ConfigEdit.PickedOffVariant({ variant })),
            value: config.offVariant,
          })
        ),
      ],
      rows: [
        TargetRows(html, view),
        RuleRows(html, view),
        AddRows(html, view, { form: exceptionForm(i18n) }),
        Everybody(html, view),
      ],
      sign: [
        Switch(html, {
          isOn: config.on,
          label: editorTexts(i18n).text("switch"),
          onToggle: (isOn) => edited(ConfigEdit.Switched({ isOn })),
        }),
      ],
    }),
  ]);
};
