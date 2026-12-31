import * as Effect from "effect/Effect";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import type * as Locator from "effect/ui/testing/Locator";

import type { openApp } from "#test/setup/browser.ts";

type App = Effect.Success<typeof openApp>;

type Row = (number: number) => Locator.Locator;

/** Checks that the list ends with this row. */
export const expectEnd = Effect.fnUntraced(function* (
  app: App,
  row: Row,
  last: number
) {
  yield* app.expect(row(last)).toExist();

  yield* app.expect(row(last + 1)).toBeAbsent();
});

/** Scrolls through the whole list. Checks after which row each part ends, and that the last one offers no more. */
export const scrollThrough = Effect.fnUntraced(function* (
  app: App,
  {
    ends: [first, ...others],
    more,
    row,
  }: {
    readonly ends: readonly [number, ...number[]];
    readonly more: Locator.Locator;
    readonly row: Row;
  }
) {
  yield* expectEnd(app, row, first);

  for (const last of others) {
    yield* app.mounted(HtmlMount.OnScreen, true);

    yield* expectEnd(app, row, last);
  }

  yield* app.expect(more).toBeAbsent();
});

/** Asks twice for more rows of a list with more than 100 rows, and checks that the first new one has the focus. */
export const askTwiceForMore = Effect.fnUntraced(function* (
  app: App,
  { more, row }: { readonly more: Locator.Locator; readonly row: Row }
) {
  yield* app.click(more);

  yield* app.expect(row(51)).toBeFocused();

  yield* app.click(more);

  yield* app.expect(row(101)).toBeFocused();
});
