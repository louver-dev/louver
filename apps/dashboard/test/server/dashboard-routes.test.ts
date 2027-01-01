import { assert, describe, it } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";

import { AppRoute } from "#dashboard/routes.ts";
import { arcadeOf, kiosk, mira } from "#test/setup/kiosk.ts";
import { louverRoutes, sessionCookie } from "#test/setup/louver.ts";
import { signedQuery } from "#test/setup/louver/consent.ts";
import { startServer } from "#test/setup/server.ts";

const signedIn = { cookie: sessionCookie };

const nonceOf = (text: string, before: string) =>
  new RegExp(`${before}(?<nonce>[^'"]+)`, "u").exec(text)?.groups?.["nonce"];

const expectRedirect = Effect.fnUntraced(function* ({
  headers,
  location,
  path,
}: {
  readonly headers: Record<string, string>;
  readonly location: string;
  readonly path: string;
}) {
  const fetchPage = yield* startServer(louverRoutes());
  const response = yield* fetchPage(path, headers);

  assert.strictEqual(response.status, HttpStatus.fromLiteral("Found"));

  assert.strictEqual(response.headers.get("location"), location);
});

describe("an address that leads to another one", () => {
  it.effect.each([
    {
      headers: {},
      location: "/sign-in?next=%2Fprojects%2Fkiosk%2Fflags%3Fquery%3Da",
      path: "/projects/kiosk/flags?query=a",
      title: "leads a visitor to the sign-in, and back to the page",
    },
    {
      headers: {},
      location: "/sign-in",
      path: "/",
      title: "leads a visitor to the sign-in",
    },
    {
      headers: signedIn,
      location: "/projects/kiosk/flags",
      path: "/",
      title: "leads a user to the first project",
    },
    {
      headers: signedIn,
      location: "/projects/kiosk/segments",
      path: "/sign-in?next=/projects/kiosk/segments",
      title: "leads a user past the sign-in",
    },
    {
      headers: signedIn,
      location: `/consent?${signedQuery}`,
      path: AppRoute.SignIn.href({
        search: { next: `/consent?${signedQuery}` },
      }),
      title: "leads a user past the sign-in with the whole signed request",
    },
    {
      headers: signedIn,
      location: "/",
      path: "/sign-in?next=https://example.com",
      title: "never leads to another origin",
    },
  ])("$title", expectRedirect);
});

describe("an address with a wrong value", () => {
  it.effect.each([
    {
      location: "/projects/kiosk/flags?ref=mail",
      path: "/projects/kiosk/flags?group=bogus&ref=mail",
      title: "only the wrong value out of an address",
    },
    {
      location: "/projects/kiosk/flags",
      path: "/projects/kiosk/flags/?group=bogus",
      title: "the wrong value and the last slash out of an address",
    },
    {
      location: "/projects/kiosk/flags?ref=mail",
      path: "//projects//kiosk/flags?group=bogus&ref=mail",
      title: "the wrong value and double slashes out of an address",
    },
    {
      location: `/sign-in?${signedQuery}`,
      path: `/sign-in?notice=bogus&${signedQuery}`,
      title: "only the wrong value out of a signed request",
    },
  ])("takes $title", ({ location, path }) =>
    expectRedirect({ headers: signedIn, location, path })
  );
});

describe("the dashboard on the server", () => {
  it.effect("shows the sign-in to a user whom an assistant sent", () =>
    Effect.gen(function* () {
      const fetchPage = yield* startServer(louverRoutes());
      const response = yield* fetchPage("/sign-in?sig=a", signedIn);

      assert.strictEqual(response.status, HttpStatus.fromLiteral("Ok"));
    })
  );

  it.effect("renders a project that is not among the first ones", () =>
    Effect.gen(function* () {
      const fetchPage = yield* startServer(
        louverRoutes({
          flags: [flagOf(1)],
          projects: [...Arr.makeBy(12, arcadeOf), kiosk],
        })
      );

      const response = yield* fetchPage("/projects/kiosk/flags", signedIn);
      const page = yield* Effect.promise(() => response.text());

      assert.strictEqual(response.status, HttpStatus.fromLiteral("Ok"));

      assert.include(page, "Project Kiosk");

      assert.include(page, flagOf(1).name);
    })
  );

  it.effect("renders a page with its data, the language and the theme", () =>
    Effect.gen(function* () {
      const fetchPage = yield* startServer(
        louverRoutes({ flags: [flagOf(1)] })
      );

      const response = yield* fetchPage("/projects/kiosk/flags", {
        cookie: `${sessionCookie}; louver.language=de; louver.theme=dark`,
      });

      const page = yield* Effect.promise(() => response.text());

      assert.match(page, /<html[^>]* lang="de"/u);

      assert.match(page, /<html[^>]* data-theme="dark"/u);

      assert.include(page, 'name="color-scheme" content="dark"');

      assert.include(page, "Projekt Kiosk");

      assert.include(page, "Lena Hofmann");

      assert.include(page, 'href="/projects/kiosk/flags/flag-1"');

      assert.strictEqual(
        response.headers.get("cache-control"),
        "private, no-store"
      );
    })
  );

  it.effect("ends each of its own requests after the answer", () =>
    Effect.gen(function* () {
      const opened = yield* Ref.make(0);
      const closed = yield* Ref.make(0);

      const countRequests = HttpRouter.middleware(
        (response) =>
          Effect.acquireRelease(Ref.update(opened, Num.increment), () =>
            Ref.update(closed, Num.increment)
          ).pipe(Effect.andThen(response)),
        { global: true }
      );

      const fetchPage = yield* louverRoutes().pipe(
        Layer.merge(countRequests),
        startServer
      );

      const response = yield* fetchPage("/projects/kiosk/flags", signedIn);

      yield* Effect.promise(() => response.text());

      yield* TestClock.adjust(0);

      const ofThePage = yield* Ref.get(opened);
      const ended = yield* Ref.get(closed);

      assert.isAbove(ofThePage, 1);

      assert.strictEqual(ended, ofThePage);
    })
  );

  it.effect.each([
    {
      attributes: "; Path=/; HttpOnly; SameSite=Lax",
      origin: "http://localhost",
    },
    {
      attributes: "; Path=/; HttpOnly; Secure; SameSite=Lax",
      origin: "https://flags.example",
    },
  ])("keeps a choice for a year at $origin", ({ attributes, origin }) =>
    Effect.gen(function* () {
      const fetchPage = yield* startServer(louverRoutes());

      const response = yield* fetchPage(
        "/louver/preferences",
        { origin },
        '{"name":"language","value":"de"}'
      );

      assert.strictEqual(
        response.headers.get("set-cookie"),
        `louver.language=de; Max-Age=31536000${attributes}`
      );
    })
  );

  it.effect("keeps no other cookie", () =>
    Effect.gen(function* () {
      const fetchPage = yield* startServer(louverRoutes());

      const response = yield* fetchPage(
        "/louver/preferences",
        {},
        '{"name":"session","value":"a"}'
      );

      assert.strictEqual(response.status, HttpStatus.fromLiteral("BadRequest"));

      assert.isNull(response.headers.get("set-cookie"));
    })
  );

  it.effect("sends the form of the sign-in with an empty password", () =>
    Effect.gen(function* () {
      const fetchPage = yield* startServer(louverRoutes());
      const response = yield* fetchPage("/sign-in");
      const page = yield* Effect.promise(() => response.text());

      assert.include(page, '"password":""');
    })
  );

  it.effect("runs only the scripts of the page, with a new nonce", () =>
    Effect.gen(function* () {
      const fetchPage = yield* startServer(louverRoutes());

      const nonces = yield* Effect.forEach(
        ["/sign-in", "/sign-in"],
        Effect.fnUntraced(function* (path) {
          const response = yield* fetchPage(path);
          const page = yield* Effect.promise(() => response.text());
          const policy = response.headers.get("content-security-policy") ?? "";
          const nonce = nonceOf(policy, "script-src 'nonce-");

          assert.isDefined(nonce);

          assert.strictEqual(nonceOf(page, 'id="state" nonce="'), nonce);

          return nonce;
        }),
        { concurrency: 1 }
      );

      assert.notStrictEqual(nonces[0], nonces[1]);
    })
  );

  it.effect("keeps other origins and unsafe HTML out of a page", () =>
    Effect.gen(function* () {
      const fetchPage = yield* startServer(louverRoutes());
      const { headers } = yield* fetchPage("/sign-in");

      assert.strictEqual(headers.get("x-frame-options"), "DENY");

      assert.strictEqual(
        headers.get("cross-origin-resource-policy"),
        "same-origin"
      );

      assert.include(headers.get("permissions-policy"), "camera=()");

      assert.include(
        headers.get("content-security-policy"),
        "require-trusted-types-for 'script'"
      );
    })
  );

  it.effect("answers other addresses with a page or a redirect", () =>
    Effect.gen(function* () {
      const fetchPage = yield* startServer(louverRoutes());
      const unknown = yield* fetchPage("/unknown");
      const slash = yield* fetchPage("/profile/");
      const asset = yield* fetchPage("/assets/unknown.js");

      assert.strictEqual(unknown.status, HttpStatus.fromLiteral("NotFound"));

      assert.include(unknown.headers.get("content-type"), "text/html");

      assert.strictEqual(
        slash.status,
        HttpStatus.fromLiteral("MovedPermanently")
      );

      assert.strictEqual(slash.headers.get("location"), "/profile");

      assert.strictEqual(asset.status, HttpStatus.fromLiteral("NotFound"));
    })
  );
});

describe("a page that does not exist", () => {
  it.effect.each([
    {
      path: "/projects/unknown/audit-log",
      title: "a project that is not there",
    },
    {
      path: "/projects/kiosk/flags/unknown",
      title: "a flag that is not there",
    },
    {
      path: "/projects/kiosk/segments/unknown",
      title: "a segment that is not there",
    },
    {
      path: "/projects/kiosk/flags?env=unknown",
      title: "an environment that is not there",
    },
    { path: "/audit-log", title: "the log of all projects without an owner" },
    { path: "/new-project", title: "the form for a project without an owner" },
    { path: "/users", title: "the users without an owner" },
  ])("answers with the navigation and the status 404 for $title", ({ path }) =>
    Effect.gen(function* () {
      const fetchPage = yield* startServer(louverRoutes({ user: mira }));
      const response = yield* fetchPage(path, signedIn);

      assert.strictEqual(response.status, HttpStatus.fromLiteral("NotFound"));

      const page = yield* Effect.promise(() => response.text());

      assert.match(page, /<nav\b/u);

      assert.notInclude(page, 'href="/users"');
    })
  );
});
