import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { AppRoute } from "#dashboard/routes.ts";
import { takeBasePath } from "#dashboard/server/base-path.ts";

describe("the base path", () => {
  it.effect("is one for all links of a process", () =>
    Effect.gen(function* () {
      yield* takeBasePath("/tool");

      yield* takeBasePath("/tool");

      assert.strictEqual(AppRoute.Profile.href(), "/tool/profile");

      const error = yield* Effect.flip(takeBasePath("/other"));

      assert.strictEqual(
        error.message,
        'This process serves the dashboard at "/tool/", so it cannot serve it at "/other/" too.'
      );
    })
  );
});
