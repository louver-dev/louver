import type { Serve } from "@louver/core/ruleset/serve";
import { Icon } from "@louver/ui/icon";
import { ShareSign } from "@louver/ui/share-bar";
import * as Arr from "effect/Array";
import type * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { WithVariants } from "../../domain/variants.ts";
import type { EditableConfig } from "../../flag-config/editable-config.ts";
import type { Translator } from "../../i18n.ts";
import { StateIcon } from "../components/state-icon.ts";
import { variantName } from "../variant-words.ts";
import { ConditionLine } from "./condition-line.ts";
import { Outcomes } from "./outcomes.ts";
import { RulesFrame, everybodyText } from "./rules-frame.ts";
import { Step, decides, everybodyRow, targetRow } from "./step.ts";
import { TargetLine } from "./target-line.ts";

const namedValues = 8;

export interface RulesPanelOptions {
  readonly config: EditableConfig;
  /** The row that decided about the answer for a person, to light it up. */
  readonly decidingRow: Option.Option<string>;
  readonly flag: WithVariants;
  readonly i18n: Translator;
  readonly segmentName: (key: string) => string;
}

/** Who gets what from a flag in one environment, in the order that Louver checks it. */
export const RulesPanel = <M>(html: Html.H<M>, options: RulesPanelOptions) => {
  const { config, decidingRow, flag, i18n, segmentName } = options;
  const { fallthrough, offVariant, on, rules, targets } = config;
  const everybody = everybodyText(i18n, config);

  const verdictOn = (row: string) => decides(i18n, decidingRow, row);

  const served = (serve: Serve) => [
    Outcomes(html, { flag, i18n, offVariant, serve }),
  ];

  const rows = html.ol.children(
    Arr.map(targets, ({ keys, kind, variant }) =>
      Step(html, {
        decides: verdictOn(targetRow({ kind, variant })),
        gets: served({ type: "variant", variant }),
        getsLabel: i18n.text("rules.gets"),
        key: targetRow({ kind, variant }),
        sign: [Icon(html, kind === "user" ? "person" : "segment")],
        who: [TargetLine(html, { i18n, keys, kind })],
      })
    ),
    Arr.map(rules, ({ conditions, id, serve }, index) =>
      Step(html, {
        decides: verdictOn(id),
        gets: served(serve),
        getsLabel: i18n.text("rules.serves", { place: `${index + 1}` }),
        key: id,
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
    Step(html, {
      decides: verdictOn(everybodyRow),
      gets: served(fallthrough),
      getsLabel: everybody,
      key: everybodyRow,
      sign: [],
      who: [html.b.class("font-bold").children(everybody)],
    })
  );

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
    rows: [rows],
    sign: [
      html.span
        .class("grid h-5 place-items-center [&_svg]:size-4.5")
        .children(StateIcon(html, on ? "on" : "off")),
    ],
  });
};
