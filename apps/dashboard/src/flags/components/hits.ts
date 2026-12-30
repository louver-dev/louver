import type { ListedFlagSchema } from "@louver/contracts/flag/list/answer";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { highlight } from "#dashboard/domain/highlight.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** A text in which the words of the search are marked. */
export const Hits = <M>(html: Html.H<M>, text: string, query: string) =>
  Arr.map(highlight(text, query), ({ isHit, text: part }) =>
    isHit
      ? html.mark.class("rounded-2xs bg-sky/26 text-inherit").children(part)
      : part
  );

/** Why a search found a flag, in words. */
export const reasonHits = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly query: string;
    readonly reasons: (typeof ListedFlagSchema.Type)["reasons"];
  }
) => {
  const { i18n, query, reasons } = options;

  const names = {
    description: "",
    maintainer: `${i18n.text("flags.column.maintainer")} `,
    tag: `${i18n.text("flags.column.tag")} `,
    variant: `${i18n.text("flags.variantHit")} `,
  };

  return Arr.map(reasons, ({ kind, text }) => ({
    kind,
    parts: [names[kind], ...Hits(html, text, query)],
  }));
};
