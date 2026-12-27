import type { UserId } from "@louver/contracts/user/user";
import { APIError } from "better-auth/api";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { claim } from "./claims.ts";

const CodeSignIn = Schema.Struct({
  body: Schema.Struct({ code: Schema.String }),
  context: Schema.Struct({ session: Schema.optional(Schema.Null) }),
  path: Schema.Literal("/two-factor/verify-totp"),
});

/** Whether a request ends a sign-in with a code from an authenticator app. */
export const isCodeSignIn = Schema.is(CodeSignIn);

/**
 * Lets each code from an authenticator app start one session, so a code that somebody saw is worth
 * nothing after the user signed in with it. A second sign-in with the code starts again with the
 * password. An app shows a code for 30 seconds, and Better Auth takes it for 90.
 */
export const requireNewCode = Effect.fn("requireNewCode")(function* (
  { body }: typeof CodeSignIn.Type,
  userId: UserId
) {
  const isNew = yield* claim(`code:${userId}:${body.code}`, "2 minutes");

  return yield* isNew
    ? Effect.void
    : Effect.fail(
        new APIError("UNAUTHORIZED", {
          code: "INVALID_TWO_FACTOR_COOKIE",
          message: "This code was used before",
        })
      );
});
