import assert from "node:assert/strict";

import { layer } from "@louver/db/durable-object";
import type { DurableObject } from "@louver/db/test-durable-object";
import { durableObject } from "@louver/db/test-durable-object";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import {
  Services,
  checkout,
  createShop,
  named,
  serving,
  servingSegment,
  testers,
} from "./shop.ts";
import { Watching, watchedLists } from "./watched-lists.ts";

const manySegments = Effect.gen(function* () {
  const flags = yield* Flags;
  const segments = yield* Segments;
  const { inProduction, projectId } = yield* createShop;
  const names = Arr.makeBy(120, (index) => `group-${index}`);

  yield* Effect.forEach(
    names,
    (name) => segments.create({ ...testers, ...named(name), projectId }),
    { concurrency: 1, discard: true }
  );

  const { rules, ...rest } = servingSegment("testers");

  yield* flags.saveConfig({
    ...inProduction,
    config: {
      ...rest,
      rules: Arr.flatMap(names, (name) =>
        Arr.map(rules, (rule) => ({
          ...rule,
          conditions: [{ negate: false, segment: name, type: "segment" }],
          id: name,
        }))
      ),
    },
    expectedRevision: 0,
  });

  const { reason } = yield* flags.evaluate({
    ...inProduction,
    context: { user: { key: "ada" } },
  });

  assert.deepEqual(reason, { rollout: false, type: "fallthrough" });
});

const manyNewConfigurations = Effect.gen(function* () {
  const flags = yield* Flags;
  const { inProduction, projectId } = yield* createShop;

  yield* watchedLists(projectId);

  yield* Effect.forEach(
    Arr.makeBy(120, (index) => named(`flag-${index}`)),
    Effect.fnUntraced(function* (name) {
      const { id } = yield* flags.create({ ...checkout, ...name, projectId });

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("beta"),
        expectedRevision: 0,
        flagId: id,
      });
    }),
    { concurrency: 1, discard: true }
  );

  const { flags: known } = yield* watchedLists(projectId);

  const expected = yield* flags.overview(projectId);

  assert.deepEqual(known, expected);
});

export const Louver: DurableObject = durableObject({
  "many new configurations": Effect.provide(
    manyNewConfigurations,
    Watching.pipe(Layer.provideMerge(layer))
  ),
  "many segments": Effect.provide(
    manySegments,
    Services.pipe(Layer.provideMerge(layer))
  ),
});
