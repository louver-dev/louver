import { reasonsOf } from "@louver/contracts/flag/rank";
import type { Searchable } from "@louver/contracts/flag/rank";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { highlight } from "../../domain/highlight.ts";
import type { Translator } from "../../texts/i18n.ts";

/** A text in which the words of the search are marked. */
export const Hits = <M>(html: Html.H<M>, text: string, query: string) =>
  Arr.map(highlight(text, query), ({ isHit, text: part }) =>
    isHit
      ? html.mark.class("rounded-2xs bg-sky/26 text-inherit").children(part)
      : part
  );

/** Why a search found a flag, for each word that is neither in its name nor in its key. */
export const reasonHits = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly listed: Searchable;
    readonly query: string;
  }
) => {
  const { i18n, listed, query } = options;

  const names = {
    description: "",
    maintainer: `${i18n.text("flags.column.maintainer")} `,
    tag: `${i18n.text("flags.column.tag")} `,
    variant: `${i18n.text("flags.variantHit")} `,
  };

  return Arr.map(reasonsOf(listed, query), ({ kind, text }) => ({
    kind,
    parts: [names[kind], ...Hits(html, text, query)],
  }));
};
