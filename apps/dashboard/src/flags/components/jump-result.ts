import type { EntityKey } from "@louver/contracts/key";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { ListedFlag } from "../../domain/flag-list.ts";
import type { Translator } from "../../i18n.ts";
import { Hits, reasonHits } from "./hits.ts";
import { StateIcon } from "./state-icon.ts";

/** What the jump search shows for a flag: its state, its name and key, and why the search found it. */
export const JumpResult = <M>(
  html: Html.H<M>,
  options: {
    /** The flag on the page. */
    readonly current: Option.Option<EntityKey>;
    readonly i18n: Translator;
    readonly listed: ListedFlag;
    readonly query: string;
  }
) => {
  const { current, i18n, listed, query } = options;
  const { flag, serving } = listed;
  const state = i18n.text(`flags.state.${serving.state}`);

  const reasons = Arr.map(reasonHits(html, options), ({ parts }) =>
    html.span.children(parts)
  );

  const notes = Option.contains(current, flag.key)
    ? [html.span.children(i18n.text("jump.current")), ...reasons]
    : reasons;

  return [
    html.div
      .class(
        "flex items-center gap-x-3 max-tablet:flex-col max-tablet:items-stretch"
      )
      .children(
        html.span
          .class("flex min-w-0 flex-1 items-center gap-2 wrap-anywhere")
          .children(
            StateIcon(html, serving.state),
            html.span.children(
              html.span.class("sr-only").children(`${state}: `),
              Hits(html, flag.name, query)
            )
          ),
        html.span
          .class(
            "max-w-1/2 truncate text-sm text-soft max-tablet:max-w-full max-tablet:ps-5.5"
          )
          .children(Hits(html, flag.key, query))
      ),
    Arr.isArrayNonEmpty(notes) &&
      html.div
        .class("ps-5.5 text-sm text-pretty text-soft")
        .children(Arr.intersperse(notes, ", ")),
  ];
};
