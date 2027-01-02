import { assert } from "@effect/vitest";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { ContextKeys } from "#server/context-key/context-keys.ts";
import { isOneOf, saveAll, servingBeta, unwanted } from "#test/setup/ada.ts";
import { onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  createShop,
  editFlag,
  named,
  serving,
  servingSegment,
  testers,
} from "#test/setup/shop.ts";

const key = "4711";

const found = Effect.fnUntraced(function* (projectKey: string, text: string) {
  const contextKeys = yield* ContextKeys;
  const { texts } = yield* contextKeys.search({ ...unwanted, key: text });

  return Arr.flatMap(texts, ({ project, type }) =>
    project.key === projectKey ? [type] : []
  );
});

onSqlite(ContextKeys.layer.pipe(Layer.provideMerge(Services)), (it) => {
  it.effect("a flag with the key as a word in a variant is in the search", () =>
    Effect.gen(function* () {
      const contextKeys = yield* ContextKeys;

      const shops = yield* Effect.all(
        [createShop, createShop, createShop, createShop],
        { concurrency: 1 }
      );

      const variants = [
        { id: "zo-1", value: true },
        { id: "on", value: { "zo-1": 1 } },
        { id: "on", value: ["x", "ZO-1!"] },
        { id: "on", value: "zo-12" },
      ];

      yield* Effect.forEach(
        Arr.zip(shops, variants),
        ([{ flag, projectId }, variant]) =>
          editFlag(
            { flagId: flag.id, projectId },
            {
              defaultVariants: { off: "off", on: "off" },
              variants: [variant, { id: "off", value: false }],
            }
          ),
        { concurrency: 1 }
      );

      const { texts } = yield* contextKeys.search({
        ...unwanted,
        key: "zo-1",
      });

      assert.sameMembers(
        Arr.map(texts, ({ project }) => project.key),
        Arr.map(Arr.take(shops, 3), ({ projectKey }) => projectKey)
      );
    })
  );

  it.effect("the position of a value in a list is not a text", () =>
    Effect.gen(function* () {
      const { flag, projectId, projectKey } = yield* createShop;

      yield* editFlag(
        { flagId: flag.id, projectId },
        {
          variants: [
            { id: "on", value: ["x"] },
            { id: "off", value: { sizes: ["s", "m"] } },
            { id: "beta", value: false },
          ],
        }
      );

      const types = yield* found(projectKey, "0");

      assert.deepStrictEqual(types, []);
    })
  );

  it.effect.each([
    { config: serving(key), place: "a variant for everybody" },
    {
      config: { ...serving("on"), offVariant: key },
      place: "a variant if off",
    },
    {
      config: {
        ...serving("on"),
        targets: [{ keys: ["ada"], kind: "user", variant: key }],
      },
      place: "a variant for one person",
    },
    {
      config: {
        ...serving("on"),
        rules: [
          {
            ...servingBeta("germany", isOneOf("country", "DE")),
            serve: { type: "variant" as const, variant: key },
          },
        ],
      },
      place: "a variant in a rule",
    },
    {
      config: {
        ...serving("on"),
        fallthrough: {
          kind: "user",
          split: [
            { variant: "on", weight: 50_000 },
            { variant: key, weight: 50_000 },
          ],
          type: "rollout" as const,
        },
      },
      place: "a variant for a part of the people",
    },
    { config: servingSegment(key), place: "a segment" },
    {
      config: {
        ...serving("on"),
        rules: [servingBeta("attribute", isOneOf(key, "x"))],
      },
      place: "an attribute",
    },
    {
      config: {
        ...serving("on"),
        rules: [
          servingBeta("number", {
            ...isOneOf("managerId"),
            test: { operator: "greaterThanOrEqual", value: 4711 },
          }),
        ],
      },
      place: "a number",
    },
  ])(
    "a flag is in the search if the key is $place in an older version",
    ({ config }) =>
      Effect.gen(function* () {
        const segments = yield* Segments;
        const { flag, inProduction, projectId, projectKey } = yield* createShop;
        const ref = { flagId: flag.id, projectId };

        const segment = yield* segments.create({
          ...testers,
          ...named(key),
          projectId,
        });

        yield* editFlag(ref, {
          variants: [...flag.variants, { id: key, value: true }],
        });

        yield* saveAll(inProduction, [config, serving("on")]);

        yield* editFlag(ref, { variants: flag.variants });

        yield* segments.delete({ projectId, segmentId: segment.id });

        const types = yield* found(projectKey, key);

        assert.deepStrictEqual(types, ["flag"]);
      })
  );

  it.effect("a segment with the key in its name is in the search", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { projectId, projectKey } = yield* createShop;

      yield* segments.create({ ...testers, ...named(key), projectId });

      const types = yield* found(projectKey, key);

      assert.deepStrictEqual(types, ["segment"]);
    })
  );
});
