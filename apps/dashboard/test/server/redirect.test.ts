import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { AppRoute, WorkspaceRoute } from "#dashboard/routes.ts";
import { withoutKeys } from "#dashboard/server/redirect.ts";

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
