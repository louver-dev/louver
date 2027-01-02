import * as Arr from "effect/Array";
import type * as Effect from "effect/Effect";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";

/** The key that the app of the user gets. */
export const appKey = "JBSWY3DPEHPK3PXP";

/** The code that the app shows, at any time. */
export const appCode = "123456";

/** The codes for a sign-in without the app. The server takes only the first one. */
export const backupCodes = ["aaaaa-11111", "bbbbb-22222"] as const;

/** A code that is one wrong code too many, so no code works for a while. */
export const lockingCode = "000000";

/** A code that comes too late, so the sign-in starts again. */
export const lateCode = "999999";

/** A code for an account that has no two-factor authentication any more. */
export const uselessCode = "111111";

const refuse = (
  code: string,
  status: Parameters<typeof HttpStatus.fromLiteral>[0]
) =>
  HttpServerResponse.json(
    { code, message: code },
    { status: HttpStatus.fromLiteral(status) }
  );

const address = `otpauth://totp/Louver:lena%40kiosk.example?${new URLSearchParams(
  { digits: "6", issuer: "Louver", period: "30", secret: appKey }
).toString()}`;

/**
 * The answers about two-factor authentication. `ifCode` goes on only with the right code, and
 * refuses everything else like the server.
 */
export const twoFactorAnswers = {
  ifCode:
    (kind: "app" | "backup") =>
    <E, R>(
      code: string | undefined,
      answer: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>
    ) => {
      if (code === lockingCode) {
        return refuse("ACCOUNT_TEMPORARILY_LOCKED", "TooManyRequests");
      }

      if (code === lateCode) {
        return refuse("INVALID_TWO_FACTOR_COOKIE", "Unauthorized");
      }

      if (code === uselessCode) {
        return refuse("TOTP_NOT_ENABLED", "BadRequest");
      }

      const [right, wrong] =
        kind === "app"
          ? ([appCode, "INVALID_CODE"] as const)
          : ([backupCodes[0], "INVALID_BACKUP_CODE"] as const);

      return code === right ? answer : refuse(wrong, "Unauthorized");
    },
  needsCode: HttpServerResponse.json({ twoFactorRedirect: true }),
  newBackupCodes: HttpServerResponse.json({
    backupCodes: Arr.reverse(backupCodes),
  }),
  started: HttpServerResponse.json({ backupCodes, totpURI: address }),
  wrongPassword: refuse("INVALID_PASSWORD", "BadRequest"),
};
