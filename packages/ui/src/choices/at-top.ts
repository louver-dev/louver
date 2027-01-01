import * as Effect from "effect/Effect";
import * as Component from "effect/ui/Component";
import type * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";

const ScrollUp = Mount.make("ScrollUp", {}, (mark: HTMLElement) =>
  Effect.sync(() => {
    mark.parentElement?.scrollTo({ behavior: "instant", top: 0 });

    return Component.noop;
  })
);

/** Takes the element around it back to its top whenever the `key` changes. It draws nothing. */
export const AtTop = <M>(html: Html.H<M>, key: string) =>
  html.div.key(key).attr("hidden", "").onMount(ScrollUp());
