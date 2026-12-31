import type { EmailSchema } from "@louver/contracts/user/user";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { AuthClient } from "#dashboard/api/services/auth-client.ts";
import type { AuthFailure } from "#dashboard/api/services/auth-client.ts";
import { CodeNeeded } from "#dashboard/domain/session/code-needed.ts";
import { Rejected } from "#dashboard/domain/session/rejected.ts";

const SignedIn = Schema.Struct({
  twoFactorRedirect: Schema.optional(Schema.Boolean),
  url: Schema.optional(Schema.String),
});

const addressIn = ({ url }: typeof SignedIn.Type) =>
  Option.fromUndefinedOr(url);

/** Whether an assistant sent the user to the sign-in. `query` is the part of the page address after the `?`. */
export const isFromAssistant = (query: string) =>
  new URLSearchParams(query).has("sig");

const requestOf = (query: string) =>
  isFromAssistant(query) ? { oauth_query: query } : {};

/** Signs in and out, and changes the password. The browser keeps the session in a cookie that scripts cannot read. */
export class Session extends Context.Service<
  Session,
  {
    /** Asks for a mail with a link for a new password. The answer does not say whether somebody has this email. It is `false` if this Louver sends no mails. */
    readonly askForLink: (
      email: typeof EmailSchema.Type
    ) => Effect.Effect<boolean, typeof AuthFailure.Type>;

    /** Fails with `Rejected` if `current` is wrong. It signs out the other browsers, disconnects all assistants and deletes all tokens of the user. */
    readonly changePassword: (input: {
      readonly current: Redacted.Redacted;
      readonly next: Redacted.Redacted;
    }) => Effect.Effect<void, typeof AuthFailure.Type>;

    /** Ends a sign-in that failed with `CodeNeeded`. Pass the same `query`. A browser with `isTrusted` needs no code until 30 days without a sign-in. A wrong code is `Rejected` without a reason. */
    readonly enterCode: (input: {
      readonly code: Redacted.Redacted;
      readonly isTrusted: boolean;
      /** Whether the code is from the app, or one of the backup codes. */
      readonly kind: "app" | "backup";
      readonly query: string;
    }) => Effect.Effect<Option.Option<string>, typeof AuthFailure.Type>;

    /** Moves the end of the session. Without it, the user has to sign in again after a week. */
    readonly extend: Effect.Effect<void, typeof AuthFailure.Type>;

    readonly setPassword: (input: {
      readonly password: Redacted.Redacted;
      readonly token: Redacted.Redacted;
    }) => Effect.Effect<void, typeof AuthFailure.Type>;

    /** Returns the address to open next if an assistant sent the user here. `query` is the part of the page address after the `?`. It fails with `CodeNeeded` if the user has an authenticator app. */
    readonly signIn: (input: {
      readonly email: typeof EmailSchema.Type;
      readonly password: Redacted.Redacted;
      readonly query: string;
    }) => Effect.Effect<
      Option.Option<string>,
      CodeNeeded | typeof AuthFailure.Type
    >;

    readonly signOut: Effect.Effect<void, typeof AuthFailure.Type>;
  }
>()("@louver/dashboard/session/services/session") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const { get, post } = yield* AuthClient;

      return {
        askForLink: (email) =>
          post("/request-password-link", {
            body: { email },
            success: Schema.Struct({ isMailed: Schema.Boolean }),
          }).pipe(Effect.map(({ isMailed }) => isMailed)),

        changePassword: ({ current, next }) =>
          post("/change-password", {
            body: {
              currentPassword: Redacted.value(current),
              newPassword: Redacted.value(next),
              revokeOtherSessions: true,
            },
            success: Schema.Unknown,
          }).pipe(Effect.asVoid),

        enterCode: ({ code, isTrusted, kind, query }) =>
          post(
            kind === "app"
              ? "/two-factor/verify-totp"
              : "/two-factor/verify-backup-code",
            {
              body: {
                ...requestOf(query),
                code: Redacted.value(code),
                trustDevice: isTrusted,
              },
              success: SignedIn,
            }
          ).pipe(Effect.map(addressIn)),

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
              ...requestOf(query),
              email,
              password: Redacted.value(password),
            },
            success: SignedIn,
          }).pipe(
            Effect.catchTag("Unauthorized", () =>
              Effect.fail(new Rejected({}))
            ),
            Effect.flatMap((answer) =>
              answer.twoFactorRedirect === true
                ? Effect.fail(new CodeNeeded())
                : Effect.succeed(addressIn(answer))
            )
          ),

        signOut: post("/sign-out", { body: {}, success: Schema.Unknown }).pipe(
          Effect.asVoid
        ),
      };
    })
  ).pipe(Layer.provide(AuthClient.layer));
}
