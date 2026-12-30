import { tonedVariants } from "@louver/contracts/flag/variants";
import type { WithVariants } from "@louver/contracts/flag/variants";
import { wholeWeight } from "@louver/contracts/ruleset/serve";
import type { Serve } from "@louver/core/ruleset/serve";
import { ShareSign } from "@louver/ui/share-bar";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { weightsOf } from "#dashboard/flag-config/shares.ts";
import { variantName } from "#dashboard/flags/variant-words.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** What a rule serves: each variant with its share, or only the one that everybody gets. */
export const Outcomes = <M>(
  html: Html.H<M>,
  options: {
    readonly flag: WithVariants;
    readonly i18n: Translator;
    readonly offVariant: string;
    readonly serve: Serve;
  }
) => {
  const { flag, i18n, offVariant, serve } = options;

  const weights = weightsOf(
    serve,
    Arr.map(flag.variants, ({ id }) => id)
  );

  const shown = Arr.flatMap(tonedVariants(flag, offVariant), (toned) =>
    Arr.flatMap(weights, ({ variant, weight }) =>
      variant === toned.variant && weight > 0 ? [{ ...toned, weight }] : []
    )
  );

  return html.div.children(
    html.ul.class("grid").children(
      Arr.map(shown, ({ tone, variant, weight }) =>
        html.li
          .key(variant)
          .class("flex min-h-8 items-center gap-2")
          .children(
            ShareSign(html, tone),
            html.bdi
              .class("min-w-0 flex-1 font-semibold wrap-anywhere")
              .children(variantName(i18n, flag, variant)),
            serve.type === "rollout" &&
              html.span
                .class("tabular-nums")
                .children(i18n.exactPercent(weight / wholeWeight))
          )
      )
    ),
    serve.type === "rollout" &&
      serve.kind !== "user" &&
      html.p
        .class("pb-1.5 text-sm text-soft wrap-anywhere")
        .children(i18n.text("rules.byKind", { kind: serve.kind }))
  );
};
