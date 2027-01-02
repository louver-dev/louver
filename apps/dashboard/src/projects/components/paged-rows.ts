import { Table } from "@louver/ui/table";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";

import { MoreRows } from "./more-rows.ts";

/** The name of the row that `focusRow` leads to, for the `nameRef` of a row. Only one list in a component can have it. */
export const NextRow = Html.ref("NextRow", "th");

/** Moves the focus to the row with `NextRow`. */
export const focusRow = HtmlCommand.Focus.make({ ref: NextRow }).pipe(
  Command.asNoop
);

/**
 * The first rows of a list as a `Table`, with room below it for the rows that are still to come. Take
 * `MoreRows` for a list that draws its rows in another way.
 *
 * Put it into an element with the class `kept-height`, together with what else belongs to the table.
 */
export const PagedRows = <M, R = never>(
  html: Html.H<M>,
  options: Omit<Parameters<typeof Table<M, R>>[1], "count"> &
    Parameters<typeof MoreRows<M>>[1]
) =>
  [
    Table(html, { ...options, count: options.page.count }),
    MoreRows(html, options),
  ] as const;
