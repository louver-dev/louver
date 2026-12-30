import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { AuthClient } from "#dashboard/api/services/auth-client.ts";
import type { AuthFailure } from "#dashboard/api/services/auth-client.ts";
import { plainCode } from "#dashboard/domain/session/app-code.ts";

const BackupCodes = Schema.Struct({ backupCodes: Schema.Array(Schema.String) });

const Started = Schema.Struct({
  ...BackupCodes.fields,
  totpURI: Schema.String,
});

const linesOf = ({ backupCodes }: typeof BackupCodes.Type) =>
  Redacted.make(
    Arr.join(
      Arr.map(backupCodes, (code) => Str.trim(code)),
      "\n"
    )
  );

/**
 * Turns two-factor authentication of the signed-in user on and off. Every call fails with
 * `Rejected` if the password or the code is wrong. The backup codes come as one text with a code
 * in each line, and the server never shows them again.
 */
export class TwoFactor extends Context.Service<
  TwoFactor,
  {
    /** Turns it on with the first code from the app. Call `start` before it. */
    readonly confirm: (
      code: Redacted.Redacted
    ) => Effect.Effect<void, typeof AuthFailure.Type>;

    /** Makes new backup codes. The old ones stop working. */
    readonly renewBackupCodes: (
      password: Redacted.Redacted
    ) => Effect.Effect<Redacted.Redacted, typeof AuthFailure.Type>;

    /** Makes a key for an authenticator app. `address` starts with `otpauth://` and has the key. Nothing else changes before `confirm`. */
    readonly start: (password: Redacted.Redacted) => Effect.Effect<
      {
        readonly address: Redacted.Redacted;
        readonly backupCodes: Redacted.Redacted;
      },
      typeof AuthFailure.Type
    >;

    readonly turnOff: (
      password: Redacted.Redacted
    ) => Effect.Effect<void, typeof AuthFailure.Type>;
  }
>()("@louver/dashboard/session/services/two-factor/TwoFactor") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const { post } = yield* AuthClient;

      const withPassword = <A>(
        path: string,
        password: Redacted.Redacted,
        success: Schema.Decoder<A>
      ) =>
        post(`/two-factor/${path}`, {
          body: { password: Redacted.value(password) },
          success,
        });

      return {
        confirm: (code) =>
          post("/two-factor/verify-totp", {
            body: { code: code.pipe(plainCode, Redacted.value) },
            success: Schema.Unknown,
          }).pipe(Effect.asVoid),

        renewBackupCodes: (password) =>
          withPassword("generate-backup-codes", password, BackupCodes).pipe(
            Effect.map(linesOf)
          ),

        start: (password) =>
          withPassword("enable", password, Started).pipe(
            Effect.map((started) => ({
              address: Redacted.make(started.totpURI),
              backupCodes: linesOf(started),
            }))
          ),

        turnOff: Fn.flow(
          (password: Redacted.Redacted) =>
            withPassword("disable", password, Schema.Unknown),
          Effect.asVoid
        ),
      };
    })
  ).pipe(Layer.provide(AuthClient.layer));
}
