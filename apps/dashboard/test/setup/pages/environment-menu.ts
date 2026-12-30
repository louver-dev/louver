import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import type { openApp } from "#test/setup/browser.ts";

const { role } = HtmlLocator;

/** Opens the menu of an environment in the settings, and chooses one of its actions. */
export const chooseAction = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  environment: string,
  action: "Delete" | "Rename"
) {
  yield* app.click(role("button", { name: `Actions for ${environment}` }));

  yield* app.click(role("menuitem", { name: action }));
});
