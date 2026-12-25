import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import {
  AppRoute,
  WorkspaceRoute,
  afterSignIn,
  isPublic,
} from "../src/routes.ts";

describe(afterSignIn, () => {
  it.effect.prop(
    "keeps every page for signed-in users",
    { route: WorkspaceRoute },
    ({ route }) =>
      Effect.sync(() => {
        assert.deepStrictEqual(afterSignIn(AppRoute.print(route)), {
          address: AppRoute.print(route),
          page: route,
        });
      })
  );

  it.effect.prop(
    "never leaves the dashboard",
    {
      address: Schema.String,
      start: Schema.Literals(["", "/", "//", "/\\", "https://", "data:"]),
      target: Schema.Literals(["", "consent", "consent?", "sign-in"]),
    },
    ({ address, start, target }) =>
      Effect.sync(() => {
        const { address: opened, page } = afterSignIn(
          `${start}${target}${address}`
        );

        const origin = "https://flags.example.com";

        assert.isFalse(isPublic(page));

        assert.strictEqual(new URL(opened, origin).origin, origin);

        assert.deepStrictEqual(
          AppRoute.resolve(opened).pipe(Option.map(({ route }) => route)),
          Option.some(page)
        );
      })
  );

  it("keeps everything that an assistant has signed", () => {
    const search = "?client_id=a&sig=b&unknown=c";

    assert.strictEqual(
      afterSignIn(`//consent${search}#part`).address,
      `/consent${search}`
    );
  });
});
