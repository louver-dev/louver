import { codeFor } from "@louver/auth/test-authenticator";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";

/** The code that an authenticator app shows now for `secret`, the key from the profile. */
export const readCode = Fn.flow(codeFor, Effect.orDie);
