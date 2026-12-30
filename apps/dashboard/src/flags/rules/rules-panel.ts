import type { WithVariants } from "@louver/contracts/flag/variants";
import type { Serve } from "@louver/core/ruleset/serve";
import { Icon } from "@louver/ui/icon";
import { ShareSign } from "@louver/ui/share-bar";
import * as Arr from "effect/Array";
import type * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import { wordsOf } from "#dashboard/flag-config/drafts/owner.ts";
import type { Owner } from "#dashboard/flag-config/drafts/owner.ts";
import type { EditableConfig } from "#dashboard/flag-config/editable/config.ts";
import {
  everybodyRow,
  ruleRow,
  targetNames,
} from "#dashboard/flag-config/rows.ts";
import { StateIcon } from "#dashboard/flags/components/state-icon.ts";
import { everybodyText } from "#dashboard/flags/condition-words.ts";
import { variantName } from "#dashboard/flags/variant-words.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";
import { isShortened, namedValues } from "#dashboard/texts/short-list.ts";

import { ConditionLine } from "./condition-line.ts";
import { Outcomes } from "./outcomes.ts";
import { RulesFrame } from "./rules-frame.ts";
import { Step, decides } from "./step.ts";
import { TargetLine } from "./target-line.ts";

const AllKeys = <M>(
  html: Html.H<M>,
  {
    i18n,
    keys,
  }: { readonly i18n: Translator; readonly keys: readonly string[] }
) => {
  const label = editorTexts(i18n).text("keys.all", { count: keys.length });

  return html.details
    .attr("aria-label", label)
    .children(
      html.summary
        .class("w-fit cursor-pointer text-soft hover:text-ink")
        .children(label),
      html.p.class("mt-2 wrap-anywhere").children(i18n.list(keys))
    );
};

export interface RulesPanelOptions {
  readonly config: EditableConfig;
  /** The row that decided about the answer for a person, to light it up. */
  readonly decidingRow: Option.Option<string>;
  readonly flag: WithVariants & Pick<Owner, "words">;
  readonly i18n: Translator;
  readonly segmentName: (key: string) => string;
}

/** The last row, for everybody whom no other row fits. */
export const EverybodyStep = <M>(
  html: Html.H<M>,
  options: Pick<RulesPanelOptions, "config" | "decidingRow" | "flag" | "i18n">
) => {
  const { config, decidingRow, flag, i18n } = options;
  const { fallthrough: serve, offVariant } = config;
  const text = everybodyText(i18n, config);

  return Step(html, {
    decides: decides(i18n, decidingRow, [everybodyRow]),
    gets: [Outcomes(html, { flag, i18n, offVariant, serve })],
    getsLabel: text,
    key: everybodyRow,
    sign: [],
    who: [html.b.class("font-bold").children(text)],
  });
};

/** The rows of a configuration in the order that Louver checks them, for a `StepsFrame`. */
export const RuleSteps = <M>(html: Html.H<M>, options: RulesPanelOptions) => {
  const { config, decidingRow, flag, i18n, segmentName } = options;
  const { offVariant, rules, targets } = config;

  const verdictOn = (names: readonly string[]) =>
    decides(i18n, decidingRow, names);

  const served = (serve: Serve) => [
    Outcomes(html, { flag, i18n, offVariant, serve }),
  ];

  return html.ol.children(
    Arr.map(targets, (target) =>
      Step(html, {
        below: isShortened(target.keys)
          ? [AllKeys(html, { i18n, keys: target.keys })]
          : undefined,
        decides: verdictOn(targetNames(target)),
        gets: served({ type: "variant", variant: target.variant }),
        getsLabel: wordsOf(i18n, flag).gets,
        key: targetNames(target)[0] ?? "",
        sign: [Icon(html, target.kind === "user" ? "person" : "segment")],
        who: [TargetLine(html, { i18n, target })],
      })
    ),
    Arr.map(rules, ({ conditions, id, serve }, index) =>
      Step(html, {
        decides: verdictOn([ruleRow(id)]),
        gets: served(serve),
        getsLabel:
          flag.words?.gets ??
          i18n.text("rules.serves", { place: `${index + 1}` }),
        key: ruleRow(id),
        sign: [`${index + 1}`],
        who: [
          ConditionLine(html, {
            conditions,
            i18n,
            segmentName,
            limit: namedValues,
          }),
        ],
      })
    ),
    EverybodyStep(html, options)
  );
};

/** Who gets what from a flag in one environment, in the order that Louver checks it. */
export const RulesPanel = <M>(html: Html.H<M>, options: RulesPanelOptions) => {
  const { config, flag, i18n } = options;
  const { offVariant, on } = config;

  return RulesFrame(html, {
    config,
    flag,
    i18n,
    off: [
      ShareSign(html, "stone"),
      html.bdi
        .class("min-w-0 py-1.5 wrap-anywhere")
        .children(variantName(i18n, flag, offVariant)),
    ],
    rows: [RuleSteps(html, options)],
    sign: [
      html.span
        .class("grid h-5 place-items-center [&_svg]:size-4.5")
        .children(StateIcon(html, on ? "on" : "off")),
    ],
  });
};
