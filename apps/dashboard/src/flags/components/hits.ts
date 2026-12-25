import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { highlight } from "../../domain/search.ts";

/** A text in which the words of the search are marked. */
export const Hits = <M>(html: Html.H<M>, text: string, query: string) =>
  Arr.map(highlight(text, query), ({ isHit, text: part }) =>
    isHit
      ? html.mark.class("rounded-[3px] bg-sky/26 text-inherit").children(part)
      : part
  );
