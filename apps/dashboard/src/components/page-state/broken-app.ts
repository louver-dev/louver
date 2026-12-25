import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Component from "effect/ui/Component";
import type * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";

/** What happens when an error takes the whole page away. The browser then shows the page that the server put aside for it. */
export const BrokenApp = Context.Reference<Effect.Effect<void>>(
  "@louver/dashboard/components/page-state/broken-app/BrokenApp",
  { defaultValue: () => Effect.void }
);

const ReportBroken = Mount.make("ReportBroken", {}, (_element: HTMLElement) =>
  BrokenApp.pipe(Effect.flatten, Effect.as(Component.noop))
);

/** Makes the `fallback` of a component that is the whole page. */
export const brokenFallback =
  <M>(html: Html.H<M>) =>
  (result: AsyncResult.AsyncResult<never, unknown>) =>
    AsyncResult.isFailure(result)
      ? html.div.key("broken").attr("data-broken", "").onMount(ReportBroken())
      : html.div();

/**
 * Whether an error took the whole page away, in the HTML from the server. It looks for the tag of
 * `brokenFallback`. Text of users cannot look like it, because HTML escapes the `<` in a text.
 */
export const hasBrokenApp = (html: string) =>
  /<div data-broken[ >]/u.test(html);
