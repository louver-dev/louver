import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { AppRoute, WorkspaceRoute } from "#dashboard/routes.ts";
import { withoutKeys } from "#dashboard/server/redirect.ts";
import { louverRoutes, sessionCookie } from "#test/setup/louver.ts";
import { secretEnd } from "#test/setup/louver/settings.ts";
import { startServer } from "#test/setup/server.ts";

const origin = "https://flags.example.com";

const resolve = (address: string) =>
  Option.getOrThrow(AppRoute.resolve(address));

const clean = (address: string) => {
  const { invalid, route } = resolve(address);

  return withoutKeys(route, address, invalid);
};

describe(withoutKeys, () => {
  it.effect.prop(
    "stays on the page, however the address is written",
    {
      env: Schema.String,
      ref: Schema.String,
      route: WorkspaceRoute,
      slashes: Schema.Literals(["/", "//", "///"]),
      view: Schema.String,
    },
    ({ env, ref, route, slashes, view }) =>
      Effect.sync(() => {
        const path = Str.replaceAll("/", slashes)(AppRoute.printPath(route));
        const search = new URLSearchParams({ env, ref, view });
        const address = clean(`${path}?${search.toString()}`);
        const opened = new URL(address, origin);
        const { invalid, route: page } = resolve(address);

        assert.strictEqual(opened.origin, origin);

        assert.strictEqual(opened.pathname, AppRoute.printPath(route));

        assert.strictEqual(AppRoute.printPath(page), AppRoute.printPath(route));

        assert.strictEqual(opened.searchParams.get("ref"), ref.toWellFormed());

        assert.isTrue(Arr.isReadonlyArrayEmpty(invalid));
      })
  );

  it.effect.prop(
    "never leaves Louver",
    {
      rest: Schema.String,
      start: Schema.Literals(["/", "//", "/\\", "//evil.example/", "///"]),
    },
    ({ rest, start }) =>
      Effect.sync(() => {
        assert.strictEqual(
          new URL(clean(`${start}${rest}`), origin).origin,
          origin
        );
      })
  );
});

describe("an address with an SDK key in it", () => {
  it.effect.each(
    Arr.cartesian(
      [
        ["/projects/kiosk/flags", "query"],
        ["/projects/kiosk/flags", "tag"],
        ["/projects/kiosk/segments", "query"],
        ["/projects/kiosk/segments/beta", "flags"],
        ["/projects/kiosk/settings", "query"],
        ["/projects/kiosk/audit-log", "person"],
        ["/audit-log", "person"],
        ["/users", "query"],
      ] as const,
      [{}, { cookie: sessionCookie }]
    )
  )("leads to the page without the key, from %j", ([[page, name], headers]) =>
    Effect.gen(function* () {
      const fetchPage = yield* startServer(louverRoutes());

      const response = yield* fetchPage(
        `${page}?${name}=louver_server_${secretEnd}`,
        headers
      );

      const body = yield* Effect.promise(() => response.text());

      assert.strictEqual(response.status, HttpStatus.fromLiteral("Found"));

      assert.strictEqual(response.headers.get("location"), page);

      assert.notInclude(body, secretEnd);
    })
  );

  it.effect.each([
    ["/projects/kiosk/settings?view=members&env=staging", "query"],
    ["/projects/kiosk/flags?env=staging&state=on&tag=web&sort=-name", "query"],
    ["/projects/kiosk/segments/beta?view=uses&env=staging", "flags"],
    [
      "/projects/kiosk/audit-log?about=flag&env=staging&env=production",
      "person",
    ],
  ])("keeps the other values, such as %s", ([page, name]) =>
    Effect.sync(() => {
      assert.strictEqual(
        clean(`${page}&${name}=louver_server_${secretEnd}`),
        page
      );
    })
  );
});
