import { SelectField } from "@louver/ui/field";
import { Switch } from "@louver/ui/switch";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as View from "effect/ui/View";

import { WhenChanged } from "#dashboard/components/page-state/when-changed.ts";
import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import type { EditableConfig } from "#dashboard/flag-config/editable/config.ts";
import { everybodyRow } from "#dashboard/flag-config/rows.ts";
import { everybodyText } from "#dashboard/flags/condition-words.ts";
import { RulesFrame } from "#dashboard/flags/rules/rules-frame.ts";
import { Step, decides } from "#dashboard/flags/rules/step.ts";
import { variantName } from "#dashboard/flags/variant-words.ts";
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

const Suggestions = (html: EditorHtml, { config, used }: EditorView) => {
  const conditions = Arr.flatMap(config.rules, (rule) =>
    Arr.filter(rule.conditions, (condition) => condition.type === "attribute")
  );

  const kindsOf = ({ fallthrough, rules, targets }: EditableConfig) => [
    "user",
    ...Arr.map(targets, ({ kind }) => kind),
    ...Arr.map(conditions, ({ kind }) => kind),
    ...Arr.flatMap([...rules, { serve: fallthrough }], ({ serve }) =>
      serve.type === "rollout" ? [serve.kind] : []
    ),
    ...Arr.map(used, ({ kind }) => kind),
  ];

  const List = (id: string, values: readonly string[]) =>
    html.datalist
      .id(id)
      .children(
        Arr.map(Arr.dedupe(values), (value) =>
          html.option.key(value).attr("value", value)
        )
      );

  return html.div.class("hidden").children(
    List("known-kinds", kindsOf(config)),
    List(
      "known-attributes",
      Arr.map([...conditions, ...used], ({ attribute }) => attribute)
    )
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
    Suggestions(html, view),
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
            items: Arr.map(flag.variants, ({ id }) => ({
              label: variantName(i18n, flag, id),
              value: id,
            })),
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
