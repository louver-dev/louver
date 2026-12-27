import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

/** The code without the spaces that apps show in it. */
export const plainCode = (code: Redacted.Redacted) =>
  code.pipe(Redacted.value, Str.replaceAll(/\s/gu, ""), Redacted.make);

/** Whether it has the six digits of a code from an authenticator app. */
export const isAppCode = (code: Redacted.Redacted) =>
  /^\d{6}$/u.test(code.pipe(plainCode, Redacted.value));
