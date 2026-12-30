import type { WithVariants } from "@louver/contracts/flag/variants";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import type { EditableConfig } from "#dashboard/flag-config/editable/config.ts";
import { hasOnlyFallthrough } from "#dashboard/flag-config/rows.ts";
import { isKind } from "#dashboard/flag-config/targets/targets.ts";
import { variantName } from "#dashboard/flags/variant-words.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { stepColumns } from "./step.ts";
import { StepsFrame } from "./steps-frame.ts";

const OnLead = <M>(
  html: Html.H<M>,
  options: {
    readonly config: EditableConfig;
    readonly flag: WithVariants;
    readonly i18n: Translator;
  }
) => {
  const { config, flag, i18n } = options;
  const { fallthrough, offVariant } = config;
  const isAlone = hasOnlyFallthrough(config);

  if (
    fallthrough.type === "rollout" &&
    fallthrough.kind !== "user" &&
    isKind(fallthrough.kind)
  ) {
    return i18n.rich(
      isAlone ? "rules.onLeadByKind" : "rules.onLeadElseByKind",
      { variant: (name) => html.bdi.children(name) },
      {
        kind: fallthrough.kind,
        variant: variantName(i18n, flag, offVariant),
      }
    );
  }

  const alone =
    fallthrough.type === "variant"
      ? "rules.onLeadPlain"
      : "rules.onLeadDivided";

  return i18n.text(isAlone ? alone : "rules.onLead");
};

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

  const offLead = i18n.rich(
    "rules.offLead",
    { variant: (name) => html.bdi.children(name) },
    { variant: variantName(i18n, flag, offVariant) }
  );

  return StepsFrame(html, {
    i18n,
    rows,
    sign,
    foot: [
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
        ),
    ],
    gets: i18n.text(on ? "rules.gets" : "rules.getsWhenOn"),
    label: i18n.text("flag.view.rules"),
    lead: on ? OnLead(html, { config, flag, i18n }) : offLead,
    title: i18n.text(on ? "rules.on" : "rules.off"),
  });
};
