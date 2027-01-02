import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const EntrySchema = Schema.Struct({
  "effect/ui": Schema.Struct({ index: Schema.Natural }),
  "effect/ui/scroll": Schema.optionalKey(Schema.String),
});

const readEntry = Schema.decodeUnknownOption(EntrySchema);

const withoutPage =
  (write: History["pushState"]) =>
  (...[state, unused, url]: Parameters<History["pushState"]>) => {
    write(Option.getOrNull(readEntry(state)), unused, url);
  };

/**
 * Lets each entry of the browser history only have its place and where to scroll, and nothing that a page
 * loaded or that a person typed. Whoever uses the tab next can read the entries, also after a sign-out.
 *
 * The router knows its pages in memory too, so "Back" still shows a page as the person left it. After
 * a reload, the page loads again. A new field of the router, such as `mask`, needs a place in
 * `EntrySchema`, or it is lost.
 */
export const keepPagesOutOf = (
  history: Pick<History, "pushState" | "replaceState">
) =>
  Effect.sync(() => {
    history.pushState = withoutPage(history.pushState.bind(history));
    history.replaceState = withoutPage(history.replaceState.bind(history));
  });
