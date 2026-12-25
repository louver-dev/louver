import * as Arr from "effect/Array";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Base64 from "effect/encoding/Base64";
import * as Fn from "effect/Function";
import * as Str from "effect/String";

const routerAnnouncer =
  "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0";

const stylesOf = (page: string) =>
  Fn.pipe(
    page,
    Str.matchAll(/ style="(?<style>[^"]*)"/gu),
    Arr.fromIterable,
    Arr.map(({ groups }) =>
      Fn.pipe(
        groups?.["style"] ?? "",
        Str.replaceAll("&quot;", '"'),
        Str.replaceAll("&lt;", "<"),
        Str.replaceAll("&gt;", ">"),
        Str.replaceAll("&amp;", "&")
      )
    )
  );

/**
 * Lets `page` load only the files of this origin, run only the scripts with `nonce`, and have only
 * the style attributes that the server wrote into it. Without a `nonce`, it runs no script.
 */
export const securityHeaders = Effect.fnUntraced(function* (
  page: string,
  nonce?: string
) {
  const { digest } = yield* Digest.Digest;

  const hashes = yield* Effect.forEach(
    Arr.dedupe([routerAnnouncer, ...stylesOf(page)]),
    (style) =>
      digest(Digest.sha256, new TextEncoder().encode(style)).pipe(
        Effect.map((hash) => `'sha256-${Base64.encode(hash)}'`)
      ),
    { concurrency: "unbounded" }
  );

  const policy = [
    "default-src 'none'",
    nonce === undefined
      ? "script-src 'none'"
      : `script-src 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self'",
    `style-src-attr 'unsafe-hashes' ${Arr.join(hashes, " ")}`,
    "font-src 'self'",
    "img-src 'self'",
    "connect-src 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "require-trusted-types-for 'script'",
  ];

  return {
    "content-security-policy": Arr.join(policy, "; "),
    "cross-origin-resource-policy": "same-origin",
    "permissions-policy": "camera=(), geolocation=(), microphone=()",
    "referrer-policy": "same-origin",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
  };
});
