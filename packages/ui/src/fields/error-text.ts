import type * as Html from "effect/ui/html/Html";

/**
 * Says what went wrong, below a form or beside a button: `ErrorText(html).children(problem)`. For
 * a single field, use the `error` of `Field`.
 *
 * Draw it at all times and leave it empty while all is well, because most screen readers read only
 * what appears in a place that they know. While it is empty, it takes no room.
 */
export const ErrorText = <M>(html: Html.H<M>) =>
  html.p.attr("role", "alert").class("text-danger empty:sr-only");
