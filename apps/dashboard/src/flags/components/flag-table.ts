import { Button } from "@louver/ui/button";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import * as Mount from "effect/ui/Mount";

import type { listFlags } from "../../domain/flag-list.ts";
import type { SortColumn } from "../../domain/list-search.ts";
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

const sizes = { first: 40, growth: 0.5, more: 60 } as const;

/** How many flags the table draws for a search, and how many of them the last look for more added. */
export const DrawnFlagsSchema = Schema.Struct({
  added: Schema.Natural,
  count: Schema.Natural,
  query: Schema.String,
});

/** What the table draws before a person looks for more. */
export const firstFlags: typeof DrawnFlagsSchema.Type = {
  added: 0,
  count: sizes.first,
  query: "",
};

const drawnFor = (drawn: typeof DrawnFlagsSchema.Type, query: string) =>
  drawn.query === query ? drawn : firstFlags;

/**
 * The next part of the flags. Another search starts with its first flags again.
 *
 * Each part draws all earlier rows again. So a part grows with what is drawn, and the way to the
 * end of a long list takes few parts.
 */
export const moreFlags = (
  drawn: typeof DrawnFlagsSchema.Type,
  query: string
) => {
  const { count } = drawnFor(drawn, query);
  const added = Math.max(sizes.more, Math.floor(count * sizes.growth));

  return { count: count + added, added, query };
};

const NextFlag = Html.ref("NextFlag", "a");

/** Moves the focus to the first flag that the last look for more has added. */
export const focusNextFlag = HtmlCommand.Focus.make({ ref: NextFlag }).pipe(
  Command.asNoop
);

const drawnGroups = (
  groups: ReturnType<typeof listFlags>["groups"],
  { added, count: drawn }: typeof DrawnFlagsSchema.Type
) => {
  const [, placed] = Arr.mapAccum(
    groups,
    { left: drawn, rowIndex: 2 },
    ({ left, rowIndex }, { rows, state }) => {
      const firstRow = rowIndex + (Option.isSome(state) ? 1 : 0);

      return [
        { left: left - rows.length, rowIndex: firstRow + rows.length },
        {
          rowIndex,
          state,
          count: rows.length,
          rows: Arr.map(Arr.take(rows, left), (listed, index) => ({
            listed,
            linkRef: Option.liftPredicate(
              NextFlag,
              () => left - index === added
            ),
            rowIndex: firstRow + index,
          })),
        },
      ];
    }
  );

  return Arr.filter(placed, ({ rows }) => Arr.isArrayNonEmpty(rows));
};

const Head = <M>(
  html: Html.H<M>,
  { i18n, list, onSort }: FlagTableOptions<M>
) => {
  const [direction, sorted] = list.sort;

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

export interface FlagTableOptions<M> extends FlagRowsOptions {
  /** Starts with `firstFlags`, and `moreFlags` gives the next value. */
  readonly drawn: typeof DrawnFlagsSchema.Type;
  readonly environmentName: string;
  readonly list: ReturnType<typeof listFlags>;
  /** The button for more flags. */
  readonly onMore: M;
  /** Whether the end of the drawn flags is near what a person sees. */
  readonly onNearEnd: (isNear: boolean) => M;
  readonly onSort: (column: SortColumn) => M;
}

const Rest = <M>(
  html: Html.H<M>,
  options: Pick<FlagTableOptions<M>, "i18n" | "onMore" | "onNearEnd"> & {
    readonly count: number;
    readonly left: number;
  }
) => {
  const { count, i18n, left, onMore, onNearEnd } = options;

  return html.div.class("[overflow-anchor:none]").children(
    Button(html, { onPress: onMore })
      .class("not-focus-visible:sr-only m-2")
      .children(i18n.text("flags.more")),
    html.svg
      .key(String(count))
      .attrs({ "aria-hidden": "true", height: `${left}em` })
      .class("block w-full empty-rows")
      .onMount(
        HtmlMount.OnScreen({ rootMargin: "800px 0px" }).pipe(
          Mount.map(onNearEnd)
        )
      )
  );
};

const Table = <M>(html: Html.H<M>, options: FlagTableOptions<M>) => {
  const { drawn, environmentName: environment, i18n, list } = options;

  return html.table
    .attrs({
      "aria-rowcount": String(
        1 + list.count + (list.isGrouped ? list.groups.length : 0)
      ),
      role: "table",
    })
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
      Arr.map(
        drawnGroups(list.groups, drawn),
        ({ count, rowIndex, rows, state }) =>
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
                  isBest: Option.contains(list.best, row.listed.flag.key),
                  isGrouped: list.isGrouped,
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
 * It draws only the first flags, because a page with all of a big project is slow. The rest gets as
 * much room as it will need, so that the scroll bar and a saved place stay right, and the table asks
 * for more flags before a person sees that room.
 */
export const FlagTable = <M>(html: Html.H<M>, options: FlagTableOptions<M>) => {
  const { list, query } = options;
  const drawn = drawnFor(options.drawn, query);
  const { count } = drawn;

  return [
    Table(html, { ...options, drawn }),
    list.count > count &&
      Rest(html, { ...options, count, left: list.count - count }),
  ];
};
