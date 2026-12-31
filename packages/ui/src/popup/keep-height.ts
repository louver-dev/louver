import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Stream from "effect/Stream";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import * as Mount from "effect/ui/Mount";

const highest = (kept: number, height: number) =>
  height === 0 ? 0 : Math.max(kept, height);

/**
 * Remembers how high a popup was at most since it opened, in `--kept-height` on the popup. A popup
 * above its field that is never lower than that keeps its top in one place while a search in it finds less.
 */
export const KeepHeight = Mount.makeStream(
  "KeepHeight",
  {},
  (popup: HTMLElement) =>
    HtmlMount.size(popup).pipe(
      Stream.scan(Fn.constant(0), (kept) => highest(kept, popup.offsetHeight)),
      Stream.tap((height) =>
        Effect.sync(() => {
          popup.style.setProperty("--kept-height", `${height}px`);
        })
      ),
      Stream.drain
    )
);
