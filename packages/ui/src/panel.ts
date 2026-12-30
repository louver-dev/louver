import type * as Html from "effect/ui/html/Html";

/** A frame around things that belong together: `Panel(html).class("p-4").children(...)`. */
export const Panel = <M>(html: Html.H<M>) =>
  html.div.class("rounded-lg border border-line bg-panel");
