import { mostRows } from "@louver/contracts/list/answer";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";

import type { SortColumn } from "#dashboard/domain/list-search.ts";
import { MoreFlags } from "#dashboard/projects/components/more-flags.ts";
import type { ShownFlagsSchema } from "#dashboard/projects/queries/flags/list-flags.ts";

import { FlagRow } from "./flag-row.ts";
import type { FlagRowsOptions } from "./flag-row.ts";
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

const NextFlag = Html.ref("NextFlag", "a");

/** Moves the focus to the flag that stands at `firstNew`. */
export const focusNextFlag = HtmlCommand.Focus.make({ ref: NextFlag }).pipe(
  Command.asNoop
);

const drawnGroups = (
  { groups, rows }: typeof ShownFlagsSchema.Type,
  firstNew?: number
) => {
  const [, placed] = Arr.mapAccum(
    groups,
    { from: 0, rowIndex: 2 },
    ({ from, rowIndex }, { count, state }) => {
      const firstRow = rowIndex + (Option.isSome(state) ? 1 : 0);

      return [
        { from: from + count, rowIndex: firstRow + count },
        {
          count,
          rowIndex,
          state,
          rows: Arr.map(rows.slice(from, from + count), (listed, index) => ({
            listed,
            linkRef: Option.liftPredicate(
              NextFlag,
              () => from + index === firstNew
            ),
            rowIndex: firstRow + index,
          })),
        },
      ];
    }
  );

  return Arr.filter(placed, ({ rows: drawn }) => Arr.isArrayNonEmpty(drawn));
};

const Head = <M>(
  html: Html.H<M>,
  { i18n, onSort, page }: FlagTableOptions<M>
) => {
  const [direction, sorted] = page.sort;

  return html.thead
    .attr("role", "rowgroup")
    .class("max-tablet:sr-only")
    .children(
      html.tr.attrs({ "aria-rowindex": "1", role: "row" }).children(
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

export interface FlagTableOptions<M> extends Omit<FlagRowsOptions, "query"> {
  readonly environmentName: string;
  /** Which of all flags in the table gets a ref for `focusNextFlag`. */
  readonly firstNew: number | undefined;
  /** The focus has to go to the flag at this place. */
  readonly onFocus: (place: number) => M;
  /** The table needs more flags. It can come several times. */
  readonly onMore: M;
  readonly onSort: (column: SortColumn) => M;
  readonly page: typeof ShownFlagsSchema.Type;
}

const Table = <M>(html: Html.H<M>, options: FlagTableOptions<M>) => {
  const { environmentName: environment, firstNew, i18n, page } = options;
  const { best, groups, isGrouped, question } = page;

  return html.table
    .attrs({
      "aria-rowcount": String(1 + page.count + (isGrouped ? groups.length : 0)),
      role: "table",
    })
    .class(
      "w-full table-fixed border-separate border-spacing-0 max-tablet:block"
    )
    .children(
      html.caption.class("sr-only").children(
        i18n.text(isGrouped ? "flags.captionGrouped" : "flags.caption", {
          environment,
        })
      ),
      Head(html, options),
      Arr.map(drawnGroups(page, firstNew), ({ count, rowIndex, rows, state }) =>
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
                  .attrs({ "aria-rowindex": String(rowIndex), role: "row" })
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
                              .children(i18n.number(count))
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
            Arr.map(rows, (row) =>
              FlagRow(html, {
                ...options,
                ...row,
                isBest: Option.contains(best, row.listed.key),
                isGrouped,
                query: question.query,
              })
            )
          )
      )
    );
};

/**
 * The flags of a project in one environment, in groups or as one list. In a narrow place it leaves
 * columns out, and on a phone each flag takes two lines.
 *
 * The `page` has only the first flags. The rest gets as much room as it will need, so that the scroll
 * bar and a saved place stay right, and the table asks for more flags before a person sees that room.
 */
export const FlagTable = <M>(html: Html.H<M>, options: FlagTableOptions<M>) => {
  const { i18n, page } = options;
  const { asked, question } = page;
  const count = page.rows.length;

  return [
    Table(html, options),
    MoreFlags(html, {
      onEmit: {
        FocusedFlag: ({ place }) => options.onFocus(place),
        WantedMore: () => options.onMore,
      },
      props: {
        asked,
        count,
        question,
        left: asked === mostRows ? 0 : Math.min(page.count, mostRows) - count,
      },
    }),
    asked === mostRows &&
      page.count > count &&
      html.p
        .class("px-6 py-3.5 max-tablet:px-4")
        .children(i18n.text("flags.mostShown", { rows: i18n.number(count) })),
  ];
};
