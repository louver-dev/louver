import { assert, describe, it } from "@effect/vitest";
import { flagOf, serves } from "@louver/contracts/test-overview";
import {
  DescriptionSchema,
  NameSchema,
  isStorable,
} from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Base64 from "effect/encoding/Base64";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { kiosk, lena } from "#test/setup/kiosk.ts";
import { louverRoutes, sessionCookie } from "#test/setup/louver.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";
import { startServer } from "#test/setup/server.ts";

const HostileSchema = Schema.Array(
  Schema.Union([
    Schema.Literals([
      ' style="color:red"',
      '"><b style="color:red">',
      "'; script-src *",
      "nonce-",
    ]),
    Schema.String.check(isStorable),
  ])
);

const styleOfElement = /<[a-z][^<>]* style="(?<style>[^"]*)"/gu;

const hashOf = Effect.fnUntraced(function* (style: string) {
  const { digest } = yield* Digest.Digest;
  const hash = yield* digest(Digest.sha256, new TextEncoder().encode(style));

  return `'sha256-${Base64.encode(hash)}'`;
}, Effect.provide(Digest.layerWebCrypto));

const readPolicy = Effect.fnUntraced(function* (response: Response) {
  const page = yield* Effect.promise(() => response.text());

  const policy = Str.replace(
    response.headers.get("content-security-policy") ?? "",
    /'nonce-[^']+'/u,
    "'nonce'"
  );

  const styles = Arr.map(
    Arr.fromIterable(Str.matchAll(page, styleOfElement)),
    ({ groups }) => groups?.["style"] ?? ""
  );

  yield* Effect.forEach(
    Arr.dedupe(styles),
    (style) =>
      Effect.map(hashOf(style), (hash) => {
        assert.include(policy, hash, style);
      }),
    { concurrency: 1, discard: true }
  );

  return policy;
});

const paths = [
  "/set-password",
  "/profile",
  "/projects/kiosk/flags",
  "/projects/kiosk/flags/flag-1",
];

const page = "/projects/kiosk";

const otherPages = [
  "/assistants",
  "/consent",
  "/no-page",
  "/users",
  `${page}/audit-log`,
  `${page}/flags/no-flag`,
  `${page}/flags/flag-1?view=history`,
  `${page}/flags/flag-1?view=variants`,
  `${page}/segments`,
  `${page}/settings`,
];

describe("the security policy", () => {
  it.effect("allows every style that the server writes into a page", () =>
    Effect.gen(function* () {
      const fetchPage = yield* startServer(
        louverRoutes({ ...withNewCheckout, isSignedIn: false })
      );

      const signIn = yield* Effect.flatMap(fetchPage("/sign-in"), readPolicy);

      const policies = yield* Effect.forEach(
        [...paths, ...otherPages],
        (path) =>
          Effect.flatMap(
            fetchPage(path, { cookie: sessionCookie }),
            readPolicy
          ),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(Arr.dedupe(policies), [signIn]);
    })
  );

  it.effect.prop(
    "is the same for every page and text",
    { pieces: HostileSchema },
    ({ pieces }) =>
      Effect.gen(function* () {
        const text = Arr.join(pieces, "");
        const name = NameSchema.make(`a${text}`);

        const flag = flagOf(1, {
          description: DescriptionSchema.make(text),
          environments: [serves()],
          name,
        });

        const fetchPage = yield* startServer(
          louverRoutes({
            flags: [flag],
            projects: [{ ...kiosk, name }],
            user: { ...lena, name },
          })
        );

        const policies = yield* Effect.forEach(
          paths,
          (path) =>
            Effect.flatMap(
              fetchPage(path, { cookie: sessionCookie }),
              readPolicy
            ),
          { concurrency: 1 }
        );

        assert.lengthOf(Arr.dedupe(policies), 1);
      }),
    { arbitrary: { runs: 25 }, timeout: 20_000 }
  );
});
