import { assert } from "@effect/vitest";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { columnsWith } from "@louver/db/test-find-text";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Struct from "effect/Struct";

import { ContextKeys } from "#server/context-key/context-keys.ts";
import {
  ada,
  deleteAda,
  isOneOf,
  saveAll,
  servingBeta,
  unwanted,
} from "#test/setup/ada.ts";
import { onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  createShop,
  createTesters,
  serving,
  withMembers,
} from "#test/setup/shop.ts";

const containing = (...values: readonly string[]) => ({
  ...isOneOf("email"),
  test: { operator: "contains", values } as const,
});

const inGermany = isOneOf("country", "DE");

const withRules = (...rules: FlagConfig["rules"]) => ({
  ...serving("on"),
  rules,
  targets: [{ keys: [ada], kind: "user", variant: "beta" }],
});

onSqlite(ContextKeys.layer.pipe(Layer.provideMerge(Services)), (it) => {
  it.effect("a key that is only in the rules of a segment goes too", () =>
    Effect.gen(function* () {
      const contextKeys = yield* ContextKeys;
      const segments = yield* Segments;
      const { segmentInProduction } = yield* createTesters;

      yield* segments.saveConfig({
        ...segmentInProduction,
        config: {
          ...withMembers("grace"),
          rules: [
            { conditions: [containing(ada)] },
            { conditions: [containing(ada, "@example.org")] },
            { conditions: [isOneOf("email", ada)] },
          ],
        },
        expectedRevision: 0,
      });

      const { things } = yield* contextKeys.search(unwanted);
      const end = yield* deleteAda;
      const { config } = yield* segments.getConfig(segmentInProduction);
      const left = yield* columnsWith(ada);

      assert.deepStrictEqual(
        Arr.flatMap(things, ({ inUse }) =>
          Arr.map(inUse, Struct.omit(["environment"]))
        ),
        [{ changedRules: 1, deletedRules: 2, entries: 0, rulesAboutParts: 2 }]
      );

      assert.deepStrictEqual(config.rules, [
        { conditions: [containing("@example.org")] },
      ]);

      assert.deepStrictEqual([end, left], [{ isGone: true }, []]);
    })
  );

  it.effect(
    "a rule with the key in its id is the same rule in all versions",
    () =>
      Effect.gen(function* () {
        const flags = yield* Flags;
        const { inProduction } = yield* createShop;

        yield* saveAll(inProduction, [
          withRules(servingBeta(ada, inGermany)),
          withRules(servingBeta("new", inGermany), servingBeta(ada, inGermany)),
          withRules(
            servingBeta(`no-${ada}`, inGermany),
            servingBeta(ada, inGermany)
          ),
        ]);

        yield* deleteAda;

        const history = yield* flags.history(inProduction);

        const ids = Arr.map(history, ({ config }) =>
          Arr.map(config.rules, ({ id }) => id)
        );

        const left = yield* columnsWith(ada);
        const [[other, same] = []] = ids;

        assert.deepStrictEqual(left, []);

        assert.notStrictEqual(other, same);

        assert.deepStrictEqual(ids, [
          [other, same],
          [other, same],
          ["new", same],
          [same],
        ]);
      })
  );
});
