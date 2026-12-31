import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { App } from "#test/setup/app.ts";
import { connect } from "#test/setup/client.ts";

it.live.each(["2025-03-26", "2025-06-18", "2025-11-25", "2026-07-28"])(
  "a client with the protocol %s uses the tools",
  (version) =>
    Effect.gen(function* () {
      const { call } = yield* connect("owner", { version });

      const answer = yield* call("turn_flag", {
        environment: "production",
        flag: "missing",
        on: true,
        project: "shop",
      });

      assert.deepStrictEqual(answer, {
        refused:
          'The project "shop" has no flag with this key. Call list_flags with a word of the key or the name as search to find it.',
      });
    }).pipe(Effect.scoped, Effect.provide(App))
);
