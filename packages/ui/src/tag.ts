import type * as Html from "effect/ui/html/Html";

/** A short word on something that waits for a person, such as a draft: `Tag(html).children("Draft")`. */
export const Tag = <M>(html: Html.H<M>) =>
  html.span.class(
    "inline-flex flex-none items-center rounded-sm bg-amber/14 px-1.5 text-sm font-semibold whitespace-nowrap text-amber forced-colors:border"
  );
