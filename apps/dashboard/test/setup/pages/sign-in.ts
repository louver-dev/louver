import type { UserSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import type { openApp } from "#test/setup/browser.ts";
import { passphrase } from "#test/setup/louver/session/session.ts";

const { label, role } = HtmlLocator;

/** Fills in the form for a sign-in with the right password, and sends it. */
export const signInAs = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  { email }: Pick<typeof UserSchema.Type, "email">
) {
  yield* app.type(label("Email"), email);

  yield* app.type(label("Password"), passphrase);

  yield* app.click(role("button", { name: "Sign in" }));
});
