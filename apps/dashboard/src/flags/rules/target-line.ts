import type { KeyList } from "@louver/core/ruleset/segment";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "#dashboard/texts/i18n.ts";
import { namedValues, shorten } from "#dashboard/texts/short-list.ts";

/** Who has a variant of their own, as a sentence: "Person is mira or jonas". It names the first keys of a long list. */
export const TargetLine = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly target: KeyList;
  }
) => {
  const {
    i18n,
    target: { keys, kind },
  } = options;

  return html.span.children(
    html.bdi.children(kind === "user" ? i18n.text("rules.person") : kind),
    ` ${i18n.text("operator.in.is")} `,
    html.b
      .class("font-bold")
      .children(
        html.bdi.children(
          i18n.either(shorten(keys, { i18n, limit: namedValues }))
        )
      )
  );
};
