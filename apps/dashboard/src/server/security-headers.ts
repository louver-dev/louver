import * as Arr from "effect/Array";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Base64 from "effect/encoding/Base64";

const visuallyHidden = "position:absolute;width:1px;height:1px";

const popupPlace =
  "position:absolute;inset:auto;margin:0;--available-width:100vw;--available-height:100vh";

const noSelect = "user-select:none;-webkit-user-select:none";

const fixedStyles = [
  `${visuallyHidden};margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0`,
  `${visuallyHidden};padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0`,
  popupPlace,
  `${popupPlace};pointer-events:none`,
  `position:fixed;inset:0;z-index:-2;${noSelect}`,
  `touch-action:none;${noSelect}`,
];

/**
 * Lets a page load only the files of this origin and pictures that are in the page itself, run only the scripts with `nonce`, and have only
 * the style attributes that Effect UI gives to the router, to closed menus and to rows that a person
 * can move. They are the same on every page, so nothing that a user writes changes the headers.
 * Without a `nonce`, a page runs no script.
 */
export const securityHeaders = Effect.gen(function* () {
  const { digest } = yield* Digest.Digest;

  const hashes = yield* Effect.forEach(
    fixedStyles,
    (style) =>
      digest(Digest.sha256, new TextEncoder().encode(style)).pipe(
        Effect.map((hash) => `'sha256-${Base64.encode(hash)}'`)
      ),
    { concurrency: "unbounded" }
  );

  return (nonce?: string) => {
    const policy = [
      "default-src 'none'",
      nonce === undefined
        ? "script-src 'none'"
        : `script-src 'nonce-${nonce}' 'strict-dynamic'`,
      "style-src 'self'",
      `style-src-attr 'unsafe-hashes' ${Arr.join(hashes, " ")}`,
      "font-src 'self'",
      "img-src 'self' data:",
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
  };
});
