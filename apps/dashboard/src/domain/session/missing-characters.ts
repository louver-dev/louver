import { passwordLength } from "@louver/contracts/user/credentials";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

/** How many characters a new password still needs. It is long enough at 0 or less. */
export const missingCharacters = (password: Redacted.Redacted) =>
  passwordLength.minimum - password.pipe(Redacted.value, Str.length);
