import { assert } from "@effect/vitest";
import { InvalidConfig, InvalidFlag } from "@louver/contracts/invalid-input";
import { Flags } from "@louver/server/flags";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { onEachDatabase } from "#test/setup/databases.ts";
import { Services, createShop, editFlag, serving } from "#test/setup/shop.ts";

onEachDatabase(Services, (it) => {
  it.effect("a text that a database cannot store is refused", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { flag, inProduction, projectId } = yield* createShop;
      const ref = { flagId: flag.id, projectId };
      const variants = Arr.append(flag.variants, { id: "text", value: "a\0b" });
      const targets = [{ keys: ["a\uD83D"], kind: "user", variant: "on" }];

      const invalidFlag = yield* Effect.flip(editFlag(ref, { variants }));

      const invalidConfig = yield* flags
        .saveConfig({
          ...inProduction,
          config: { ...serving("on"), targets },
          expectedRevision: 0,
        })
        .pipe(Effect.flip);

      assert.deepStrictEqual(
        [invalidFlag, invalidConfig],
        [
          new InvalidFlag({
            issues: [
              {
                message:
                  "NUL characters and broken Unicode are not allowed in a value",
                path: ["variants", flag.variants.length, "value"],
              },
            ],
          }),
          new InvalidConfig({
            issues: [
              {
                message: "NUL characters and broken Unicode are not allowed",
                path: ["targets", 0, "keys", 0],
              },
            ],
          }),
        ]
      );
    })
  );
});
