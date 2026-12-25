import type * as Html from "effect/ui/html/Html";

import type { Translator } from "../../i18n.ts";

/** Who has a variant of their own, as a sentence: "Person is mira or jonas". */
export const TargetLine = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly keys: readonly string[];
    readonly kind: string;
  }
) => {
  const { i18n, keys, kind } = options;

  return html.span.children(
    html.bdi.children(kind === "user" ? i18n.text("rules.person") : kind),
    ` ${i18n.text("operator.in.is")} `,
    html.b.class("font-bold").children(html.bdi.children(i18n.either(keys)))
  );
};
