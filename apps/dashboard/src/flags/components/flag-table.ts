import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { listFlags } from "../../domain/flag-list.ts";
import type { SortColumn } from "../../domain/list-search.ts";
import { FlagRow } from "./flag-row.ts";
import type { FlagRowOptions } from "./flag-row.ts";
import { StateIcon } from "./state-icon.ts";

const optional = {
  maintainer: "@max-[1000px]/list:hidden",
  tag: "@max-[1080px]/list:hidden",
} as const;

const columns = [
  { column: "name", look: "tablet:ps-6" },
  { column: "tag", look: `w-37.5 ${optional.tag}` },
  { column: "share", look: "w-82.5 @max-[1000px]/list:w-72.5" },
  { column: "maintainer", look: `w-42.5 ${optional.maintainer}` },
  {
    column: "changed",
    look: "w-67 pe-6 @max-[1320px]/list:w-35",
  },
] as const;

const directions = { "": "ascending", "-": "descending" } as const;
const signs = { "": "up", "-": "down" } as const;

const stuck = "[@media(min-height:35.0625rem)]:sticky";

const groupCell =
  "z-1 border-b border-line bg-sunk max-tablet:top-15 tablet:top-[calc(3.75rem+var(--bar)+var(--cols))]";

const Head = <M>(
  html: Html.H<M>,
  { i18n, list, onSort }: FlagTableOptions<M>
) => {
  const [direction, sorted] = list.sort;

  return html.thead
    .attr("role", "rowgroup")
    .class("max-tablet:sr-only")
    .children(
      html.tr.attr("role", "row").children(
        Arr.map(columns, ({ column, look }) => {
          const isSorted = column === sorted;

          return html.th
            .key(column)
            .attrs({
              "aria-sort": isSorted ? directions[direction] : undefined,
              role: "columnheader",
              scope: "col",
            })
            .class(
              "top-[calc(3.75rem+var(--bar))] z-2 h-(--cols) border-b border-line bg-page px-2 text-start text-sm font-normal text-soft",
              stuck,
              look
            )
            .children(
              html.button
                .attrs({
                  "aria-description": i18n.text("flags.sortable"),
                  type: "button",
                })
                .class(
                  "inline-flex min-h-8 items-center gap-0.75 hover:text-ink pointer-coarse:min-h-11 *:[svg]:size-3.5",
                  isSorted ? "font-semibold text-ink" : "*:[svg]:text-mark"
                )
                .on("click", onSort(column))
                .children(
                  i18n.text(`flags.column.${column}`),
                  Icon(html, isSorted ? signs[direction] : "sort")
                )
            );
        })
      )
    );
};

export interface FlagTableOptions<M> extends Omit<
  FlagRowOptions,
  "isBest" | "isGrouped" | "listed"
> {
  readonly environmentName: string;
  readonly list: ReturnType<typeof listFlags>;
  readonly onSort: (column: SortColumn) => M;
}

/**
 * The flags of a project in one environment, in groups or as one list. In a narrow place it leaves
 * columns out, and on a phone each flag takes two lines.
 */
export const FlagTable = <M>(html: Html.H<M>, options: FlagTableOptions<M>) => {
  const { environmentName: environment, i18n, list } = options;

  return html.table
    .attr("role", "table")
    .class(
      "w-full table-fixed border-separate border-spacing-0 max-tablet:block"
    )
    .children(
      html.caption.class("sr-only").children(
        i18n.text(list.isGrouped ? "flags.captionGrouped" : "flags.caption", {
          environment,
        })
      ),
      Head(html, options),
      Arr.map(list.groups, ({ rows, state }) =>
        html.tbody
          .key(Option.getOrElse(state, () => "all"))
          .attr("role", "rowgroup")
          .class("max-tablet:block")
          .children(
            Option.match(state, {
              onNone: () => false,
              onSome: (name) =>
                html.tr
                  .key("group")
                  .attr("role", "row")
                  .class("max-tablet:block")
                  .children(
                    html.th
                      .attrs({
                        colspan: "3",
                        role: "rowheader",
                        scope: "rowgroup",
                      })
                      .class(
                        groupCell,
                        "px-6 text-start font-bold max-tablet:block max-tablet:px-4",
                        stuck
                      )
                      .children(
                        html.span
                          .class("flex min-h-8.5 items-center gap-2")
                          .children(
                            StateIcon(html, name),
                            i18n.text(`flags.state.${name}`),
                            " ",
                            html.span
                              .class("font-normal tabular-nums text-soft")
                              .children(i18n.number(rows.length))
                          )
                      ),
                    Arr.map(["tag", "maintainer"] as const, (column) =>
                      html.td
                        .key(column)
                        .attr("aria-hidden", "true")
                        .class(groupCell, stuck, optional[column])
                    )
                  ),
            }),
            Arr.map(rows, (listed) =>
              FlagRow(html, {
                ...options,
                isBest: Option.contains(list.best, listed.flag.key),
                isGrouped: list.isGrouped,
                listed,
              })
            )
          )
      )
    );
};
