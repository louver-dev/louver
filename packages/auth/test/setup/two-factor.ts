import { outcomeOf } from "@louver/server/test-shop";
import * as Effect from "effect/Effect";

import { startAuthenticator } from "./authenticator.ts";
import type { openBrowser } from "./installation.ts";
import { join, password } from "./installation.ts";

export type Browser = Effect.Success<ReturnType<typeof openBrowser>>;

export const isSignedIn = ({ rpc }: Browser) =>
  rpc("users.current", undefined).pipe(
    outcomeOf,
    Effect.map((outcome) => outcome === "Success")
  );

/** Turns on two-factor authentication for the user who is signed in. */
export const turnOn = Effect.fnUntraced(function* ({ client, post }: Browser) {
  const authenticator = yield* startAuthenticator(client, password);

  yield* post("/two-factor/verify-totp", { code: yield* authenticator.code });

  return authenticator;
});

/** A new user who needs a code from an authenticator app to sign in. */
export const joinWithAuthenticator = Effect.gen(function* () {
  const user = yield* join();

  return { ...user, authenticator: yield* turnOn(user) };
});
