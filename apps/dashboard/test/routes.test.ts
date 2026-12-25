import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  AppRoute,
  WorkspaceRoute,
  isPublic,
  pageAfterSignIn,
} from "../src/routes.ts";

describe(pageAfterSignIn, () => {
  it.effect.prop(
    "keeps every page for signed-in users",
    { route: WorkspaceRoute },
    ({ route }) =>
      Effect.sync(() => {
        assert.deepStrictEqual(pageAfterSignIn(AppRoute.print(route)), route);
      })
  );

  it.effect.prop(
    "never leaves the dashboard",
    {
      address: Schema.String,
      start: Schema.Literals(["", "/", "//", "/\\", "https://", "data:"]),
    },
    ({ address, start }) =>
      Effect.sync(() => {
        const route = pageAfterSignIn(`${start}${address}`);
        const origin = "https://flags.example.com";

        assert.isFalse(isPublic(route));

        assert.strictEqual(
          new URL(AppRoute.print(route), origin).origin,
          origin
        );
      })
  );
});
