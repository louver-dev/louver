import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import type { openApp } from "#test/setup/browser.ts";
import { lena } from "#test/setup/kiosk.ts";

const { role } = HtmlLocator;

/** The question whether to sign out although there are drafts. */
export const lossOfDrafts = role("alertdialog", {
  name: "Sign out with unsaved changes?",
});

/** The answer to `lossOfDrafts` that signs out. */
export const loseDrafts = role("button", { name: "Sign out and lose drafts" });

/** Signs out with the menu of the user, whose name is `user`. */
export const signOut = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  user: string = lena.name
) {
  yield* app.click(role("button", { name: user }));

  yield* app.click(role("menuitem", { name: "Sign out" }));
});
