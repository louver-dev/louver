import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import type { openApp } from "#test/setup/browser.ts";

import { button } from "./by-name.ts";

/** The field for the name in the form for a new SDK key. */
export const keyName = HtmlLocator.label("Name", { exact: false });

/** Opens the form for a new SDK key, and types a name. */
export const nameNewKey = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  name: string
) {
  yield* app.click(button("New SDK key"));

  yield* app.type(keyName, name);
});
