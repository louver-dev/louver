import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import type { WithVariants } from "../../domain/variants.ts";
import type { EditableConfig } from "../../flag-config/editable-config.ts";
import type { Translator } from "../../i18n.ts";
import { variantName } from "../variant-words.ts";
import { stepColumns } from "./step.ts";

const isPlain = ({ rules, targets }: EditableConfig) =>
  Arr.isReadonlyArrayEmpty(rules) && Arr.isReadonlyArrayEmpty(targets);

/** The words for the people that no rule fits. */
export const everybodyText = (i18n: Translator, config: EditableConfig) =>
  i18n.text(isPlain(config) ? "rules.everyone" : "rules.everyoneElse");

/** The panel around the list of rules: whether the flag is on, and what everybody gets when it is off. */
export const RulesFrame = <
  M,
  S extends View.Children<M>,
  R extends View.Children<M>,
  O extends View.Children<M>,
>(
  html: Html.H<M>,
  options: {
    readonly config: EditableConfig;
    readonly flag: WithVariants;
    readonly i18n: Translator;
    /** What everybody gets when the flag is off. */
    readonly off: O;
    readonly rows: R;
    /** The switch, or the sign for the state. */
    readonly sign: S;
  }
) => {
  const { config, flag, i18n, off, rows, sign } = options;
  const { offVariant, on } = config;

  const onLead = i18n.text(
    isPlain(config) ? "rules.onLeadPlain" : "rules.onLead"
  );

  const offLead = i18n.rich(
    "rules.offLead",
    { variant: (name) => html.bdi.children(name) },
    { variant: variantName(i18n, flag, offVariant) }
  );

  return html.section
    .attr("aria-label", i18n.text("flag.view.rules"))
    .class("@container/rules rounded-lg border border-line bg-panel")
    .children(
      html.div
        .class("flex items-start gap-3 px-4 py-3.5")
        .children(
          sign,
          html.div.children(
            html.h2
              .class("font-bold")
              .children(i18n.text(on ? "rules.on" : "rules.off")),
            html.p
              .class("text-pretty text-soft")
              .children(on ? onLead : offLead)
          )
        ),
      html.div
        .attr("aria-hidden", "true")
        .class(
          stepColumns,
          "border-y border-line bg-sunk py-2 text-sm text-soft"
        )
        .children(
          html.span.class("col-start-2").children(i18n.text("rules.who")),
          html.span
            .class("ps-7 @max-2xl/rules:hidden")
            .children(i18n.text(on ? "rules.gets" : "rules.getsWhenOn"))
        ),
      rows,
      html.div
        .class(
          stepColumns,
          "rounded-b-lg",
          on ? "text-soft" : "bg-sunk font-semibold"
        )
        .children(
          html.p
            .class(
              "col-span-2 self-center px-4 py-3.5 text-pretty @max-2xl/rules:pb-0"
            )
            .children(i18n.text("rules.whenOff")),
          html.div
            .class(
              "flex min-w-0 items-center gap-2 py-2 ps-7 pe-4 font-semibold text-ink @max-2xl/rules:col-span-2 @max-2xl/rules:ps-4 @max-2xl/rules:pt-1"
            )
            .children(off)
        )
    );
};
