import type { ListedFlagSchema } from "@louver/contracts/flag/list/answer";
import type { FlagHitsSchema } from "@louver/contracts/flag/list/hits";
import type { EntityKey } from "@louver/contracts/key";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "#dashboard/texts/i18n.ts";

import { Hits, reasonHits } from "./hits.ts";
import { StateIcon } from "./state-icon.ts";

const everything = "/";

const JumpResult = <M>(
  html: Html.H<M>,
  options: {
    readonly current: EntityKey | undefined;
    readonly flag: typeof ListedFlagSchema.Type;
    readonly i18n: Translator;
    readonly query: string;
  }
) => {
  const {
    current,
    flag: { key, name, reasons: found, serving },
    i18n,
    query,
  } = options;

  const state = i18n.text(`flags.state.${serving.state}`);

  const reasons = Arr.map(
    reasonHits(html, { i18n, query, reasons: found }),
    ({ parts }) => html.span.children(parts)
  );

  const notes =
    current === key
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
              Hits(html, name, query)
            )
          ),
        html.span
          .class(
            "max-w-1/2 truncate text-sm text-soft max-tablet:max-w-full max-tablet:ps-5.5"
          )
          .children(Hits(html, key, query))
      ),
    Arr.isArrayNonEmpty(notes) &&
      html.div
        .class("ps-5.5 text-sm text-pretty text-soft")
        .children(Arr.intersperse(notes, ", ")),
  ];
};

/**
 * The results of the search for a flag, in groups: the state of each flag, its name and key, and why
 * the search found it. The value of a result is the key of its flag. When there are more hits, the
 * last result leads to all of them, and its value is not a key.
 */
export const jumpResults = <M>(
  html: Html.H<M>,
  options: {
    /** The flag on the page. */
    readonly current: EntityKey | undefined;
    /** What the search found, and the text that it searched for. */
    readonly found: Pick<typeof FlagHitsSchema.Type, "groups" | "total"> & {
      readonly query: string;
    };
    readonly i18n: Translator;
  }
) => {
  const {
    current,
    found: { groups, query, total },
    i18n,
  } = options;

  const results = Arr.map(groups, ({ kind, rows }) => ({
    items: Arr.map(rows, (flag) => ({
      content: JumpResult(html, { current, flag, i18n, query }),
      label: flag.name,
      value: flag.key,
    })),
    label: kind === "hits" ? undefined : i18n.text(`jump.${kind}`),
  }));

  const shown = Arr.flatMap(results, ({ items }) => items).length;
  const all = i18n.text("jump.all", { count: total });

  const more = {
    items: [
      {
        content: [html.span.class("font-semibold text-soft").children(all)],
        label: all,
        value: everything,
      },
    ],
  };

  return total > shown ? [...results, more] : results;
};
