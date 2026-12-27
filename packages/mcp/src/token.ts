import * as Digest from "effect/crypto/Digest";
import * as Mac from "effect/crypto/Mac";
import * as Effect from "effect/Effect";
import type * as Headers from "effect/http/Headers";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import type { Caller } from "./current-caller.ts";

const shortestToken = 32;

const bearer = /^bearer +(?<secret>\S+)$/iu;

const fitsInHeader = /^[!-~]*$/u;

/** Nobody can use the token, or it is easy to guess. */
export class InvalidToken extends Schema.TaggedError<
  InvalidToken,
  { readonly brand: unique symbol }
>()("InvalidToken", { reason: Schema.String }) {
  /**
   * Explains the error.
   *
   * @returns The text that appears in the log.
   */
  override get message() {
    return `The token ${this.reason}. To create a token, run: openssl rand -hex 32`;
  }
}

/**
 * Gives all rights to each request that has the token.
 *
 * @param token - The secret token.
 * @param id - The name that appears in the history of a flag.
 * @returns A function that checks the headers of a request.
 * @stability unstable
 */
export const ownerOfToken = Effect.fnUntraced(function* (
  token: Redacted.Redacted,
  id: string
) {
  const { digest } = yield* Digest.Digest;
  const secret = token.pipe(Redacted.value, Str.trim);

  if (!fitsInHeader.test(secret)) {
    return yield* new InvalidToken({
      reason:
        "has a space or a character outside ASCII, so no request can send it",
    });
  }

  if (secret.length < shortestToken) {
    return yield* new InvalidToken({
      reason: `needs at least ${shortestToken} characters`,
    });
  }

  const hash = (text: string) =>
    Effect.orDie(digest(Digest.sha256, new TextEncoder().encode(text)));

  const expected = yield* hash(secret);

  return ({ authorization = "" }: Headers.Headers) =>
    Effect.map(
      hash(bearer.exec(authorization)?.groups?.["secret"] ?? ""),
      (received) =>
        Mac.timingSafeEqual(received, expected)
          ? Option.some<Caller>({ id, roles: "everything" })
          : Option.none()
    );
});
