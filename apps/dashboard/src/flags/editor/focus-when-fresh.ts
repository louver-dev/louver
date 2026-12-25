import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Mount from "effect/ui/Mount";

/** Puts the focus into a field that appears because the person asked for it. */
export const FocusWhenFresh = Mount.make(
  "FocusWhenFresh",
  { args: { isFresh: Schema.Boolean } },
  (field: HTMLElement, { isFresh }) =>
    Effect.sync(() => {
      if (isFresh) {
        field.focus();
      }

      return Component.noop;
    })
);
