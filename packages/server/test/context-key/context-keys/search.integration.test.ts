import { assert } from "@effect/vitest";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Struct from "effect/Struct";

import { ContextKeys } from "#server/context-key/context-keys.ts";
import {
  isOneOf,
  onlyAda,
  saveAll,
  servingBeta,
  unwanted,
} from "#test/setup/ada.ts";
import { onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  createShop,
  createTesters,
  editFlag,
  named,
  serving,
} from "#test/setup/shop.ts";

const aboutEmail = (...values: readonly string[]) => ({
  ...serving("on"),
  rules: [servingBeta("email", isOneOf("email", ...values))],
});

onSqlite(ContextKeys.layer.pipe(Layer.provideMerge(Services)), (it) => {
  it.effect("a person sees before what goes, and what only looks like it", () =>
    Effect.gen(function* () {
      const contextKeys = yield* ContextKeys;
      const segments = yield* Segments;

      const {
        flag,
        inProduction,
        inStaging,
        projectId,
        projectKey,
        segmentInProduction,
      } = yield* createTesters;

      const key = { ...unwanted, key: "4711" };

      const config = {
        ...serving("on"),
        rules: [
          servingBeta("only", isOneOf("key", "4711")),
          servingBeta(
            "both",
            isOneOf("key", "4711", "4712"),
            isOneOf("plan", "pro")
          ),
          servingBeta("manager", isOneOf("managerId", "4711")),
        ],
        targets: [{ keys: ["4711", "14711"], kind: "user", variant: "beta" }],
      } satisfies FlagConfig;

      yield* saveAll(inProduction, [config, config]);

      yield* saveAll(inStaging, [config, serving("on")]);

      yield* segments.saveConfig({
        ...segmentInProduction,
        config: {
          ...onlyAda,
          excluded: [{ keys: ["4711"], kind: "team" }],
        },
        expectedRevision: 0,
      });

      yield* editFlag(
        { flagId: flag.id, projectId },
        {
          tags: ["for-4711"],
          variants: [...flag.variants, { id: "x", value: 14_711 }],
        }
      );

      const found = yield* contextKeys.search({ ...key, attributes: [] });
      const withManagers = yield* contextKeys.search(key);
      const { key: flagKey, name } = flag;
      const shop = { key: projectKey, name: named(projectKey).name };

      const shown = {
        name,
        key: flagKey,
        project: shop,
        type: "flag",
      } as const;

      assert.deepStrictEqual(Struct.omit(found, ["state"]), {
        attributes: [{ attribute: "managerId", kind: "user" }],
        similar: [{ key: "4711", kind: "team" }],
        texts: [shown],
        things: [
          {
            ...shown,
            inUse: [
              {
                changedRules: 1,
                deletedRules: 1,
                entries: 1,
                rulesAboutParts: 0,
                environment: named("production").name,
              },
            ],
            olderVersions: 2,
          },
        ],
      });

      assert.deepStrictEqual(
        Arr.flatMap(withManagers.things, ({ inUse }) =>
          Arr.map(inUse, ({ deletedRules }) => deletedRules)
        ),
        [2]
      );
    })
  );

  it.effect("each key with other spaces around it finds the others", () =>
    Effect.gen(function* () {
      const contextKeys = yield* ContextKeys;
      const { inProduction, inStaging } = yield* createShop;
      const keys = ["4799\n", " 4799", " "];

      yield* saveAll(inProduction, [aboutEmail("4799\n", " ", "")]);

      yield* saveAll(inStaging, [aboutEmail(" 4799")]);

      const found = yield* Effect.forEach(
        keys,
        (key) => contextKeys.search({ ...unwanted, key }),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(
        Arr.map(found, ({ similar }) => Arr.map(similar, ({ key }) => key)),
        [[" 4799"], ["4799\n"], []]
      );
    })
  );

  it.effect("the search also finds other spellings", () =>
    Effect.gen(function* () {
      const contextKeys = yield* ContextKeys;
      const { inProduction } = yield* createShop;

      yield* saveAll(inProduction, [
        {
          ...serving("on"),
          rules: [
            servingBeta(
              "email",
              isOneOf("email", "ZOË@Example.com", "zoë@example.com\n")
            ),
          ],
        },
      ]);

      const found = yield* contextKeys.search({
        ...unwanted,
        key: "zoë@example.com",
      });

      assert.deepStrictEqual(Struct.omit(found, ["state"]), {
        attributes: [],
        similar: [
          { key: "ZOË@Example.com", kind: "user" },
          { key: "zoë@example.com\n", kind: "user" },
        ],
        texts: [],
        things: [],
      });
    })
  );
});
