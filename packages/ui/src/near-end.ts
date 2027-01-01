import * as Component from "effect/ui/Component";
import type * as Html from "effect/ui/html/Html";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import * as Mount from "effect/ui/Mount";

/** Runs `onMore` when the person comes near the end of a list. Put it into an element that is `relative` and ends with the list. Give it another `key` when rows arrived, so that it looks again. */
export const NearEnd = <M>(
  html: Html.H<M>,
  { key, onMore }: { readonly key: string; readonly onMore: M }
) =>
  html.div
    .key(key)
    .attr("aria-hidden", "true")
    .class("pointer-events-none absolute bottom-0 h-64 max-h-full w-px")
    .onMount(
      HtmlMount.OnScreen({}).pipe(
        Mount.map((isNear) => (isNear ? onMore : Component.noop))
      )
    );
