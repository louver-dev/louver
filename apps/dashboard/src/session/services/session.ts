import type { EmailSchema } from "@louver/contracts/user/user";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { AuthClient } from "../../api/services/auth-client.ts";
import type { AuthFailure } from "../../api/services/auth-client.ts";
import { Rejected } from "../../domain/session/rejected.ts";

const SignedIn = Schema.Struct({ url: Schema.optional(Schema.String) });

/** Signs in and out, and changes the password. The browser keeps the session in a cookie that scripts cannot read. */
export class Session extends Context.Service<
  Session,
  {
    /** Fails with `Rejected` if `current` is wrong. It signs out the other browsers, disconnects all assistants and deletes all tokens of the user. */
    readonly changePassword: (input: {
      readonly current: Redacted.Redacted;
      readonly next: Redacted.Redacted;
    }) => Effect.Effect<void, typeof AuthFailure.Type>;

    /** Moves the end of the session. Without it, the user has to sign in again after a week. */
    readonly extend: Effect.Effect<void, typeof AuthFailure.Type>;

    readonly setPassword: (input: {
      readonly password: Redacted.Redacted;
      readonly token: Redacted.Redacted;
    }) => Effect.Effect<void, typeof AuthFailure.Type>;

    /** Returns the address to open next if an assistant sent the user here. `query` is the part of the page address after the `?`. */
    readonly signIn: (input: {
      readonly email: typeof EmailSchema.Type;
      readonly password: Redacted.Redacted;
      readonly query: string;
    }) => Effect.Effect<Option.Option<string>, typeof AuthFailure.Type>;

    readonly signOut: Effect.Effect<void, typeof AuthFailure.Type>;
  }
>()("@louver/dashboard/session/services/session") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const { get, post } = yield* AuthClient;

      return {
        changePassword: ({ current, next }) =>
          post("/change-password", {
            body: {
              currentPassword: Redacted.value(current),
              newPassword: Redacted.value(next),
              revokeOtherSessions: true,
            },
            success: Schema.Unknown,
          }).pipe(Effect.asVoid),

        extend: get("/get-session", { success: Schema.Unknown }).pipe(
          Effect.asVoid
        ),

        setPassword: ({ password, token }) =>
          post("/reset-password", {
            body: {
              newPassword: Redacted.value(password),
              token: Redacted.value(token),
            },
            success: Schema.Unknown,
          }).pipe(Effect.asVoid),

        signIn: ({ email, password, query }) =>
          post("/sign-in/email", {
            body: {
              email,
              password: Redacted.value(password),
              ...(new URLSearchParams(query).has("sig") && {
                oauth_query: query,
              }),
            },
            success: SignedIn,
          }).pipe(
            Effect.map(({ url }) => Option.fromUndefinedOr(url)),
            Effect.catchTag("Unauthorized", () => Effect.fail(new Rejected()))
          ),

        signOut: post("/sign-out", { body: {}, success: Schema.Unknown }).pipe(
          Effect.asVoid
        ),
      };
    })
  ).pipe(Layer.provide(AuthClient.layer));
}
