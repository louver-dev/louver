import { assert, describe, it } from "@effect/vitest";
import { FlagConfigSchema } from "@louver/contracts/flag";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { on, checkout } from "../setup/ruleset.ts";

describe(FlagConfigSchema, () => {
  it.effect("rejects repeated rules and targets on its own", () =>
    Effect.gen(function* () {
      const all = { conditions: [], id: "all", serve: on };
      const u1 = { keys: ["u1"], kind: "user", variant: "on" };

      const { message } = yield* Schema.decodeEffect(FlagConfigSchema, {
        errors: "all",
      })({ ...checkout, rules: [all, all], targets: [u1, u1] }).pipe(
        Effect.flip
      );

      assert.include(message, 'rule "all" already exists');
      assert.include(message, "this user already has a target");
    })
  );
});
