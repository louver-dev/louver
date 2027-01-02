import assert from "node:assert/strict";

import { layer } from "@louver/db/durable-object";
import type { DurableObject } from "@louver/db/test-durable-object";
import { durableObject } from "@louver/db/test-durable-object";
import { CallerSession } from "@louver/server/caller-session";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as MutableRef from "effect/MutableRef";
import * as Ref from "effect/Ref";

import { ContextKeys } from "#server/context-key/context-keys.ts";

import {
  ada,
  addOlder,
  deleteAda,
  moreThanOneStep,
  saveAll,
  unwanted,
} from "./ada.ts";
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

const requests = MutableRef.make(0);

const manyVersionsWithKey = Effect.gen(function* () {
  const { inProduction } = yield* createShop;
  const steps = yield* Ref.make<readonly number[]>([]);

  yield* saveAll(inProduction, [serving("on")]);

  yield* addOlder(inProduction, moreThanOneStep);

  yield* Effect.provideService(
    deleteAda,
    CallerSession,
    Ref.update(steps, (before) => Arr.append(before, MutableRef.get(requests)))
  );

  const [first = 0, second = 0] = yield* Ref.get(steps);

  assert.ok(
    second > first,
    `${first} requests before step 1, ${second} before step 2`
  );
});

const longListsWithLongerKeys = Effect.gen(function* () {
  const contextKeys = yield* ContextKeys;
  const { inProduction } = yield* createShop;
  const steps = yield* Ref.make<readonly number[]>([]);

  const keys = Arr.makeBy(3000, (index) => `${index}.${ada}.example`);

  const count = Ref.update(steps, (before) =>
    Arr.append(before, MutableRef.get(requests))
  );

  yield* saveAll(inProduction, [serving("on")]);

  yield* addOlder(
    inProduction,
    Arr.replicate(
      {
        ...serving("on"),
        targets: [{ keys, kind: "user", variant: "beta" }],
      },
      150
    )
  );

  yield* count;

  const { state } = yield* contextKeys.search(unwanted);

  const { isGone } = yield* contextKeys
    .delete({ ...unwanted, state })
    .pipe(Effect.provideService(CallerSession, count));

  yield* count;

  const [start = 0, transaction = 0, end = 0] = yield* Ref.get(steps);

  assert.ok(isGone);

  assert.ok(
    start < transaction && transaction < end,
    `${start} requests before the search, ${transaction} before the deletion, ${end} at the end`
  );
});

export const Louver: DurableObject = durableObject({
  "another request": Effect.sync(() => {
    MutableRef.increment(requests);
  }),
  "long lists with longer keys": Effect.provide(
    longListsWithLongerKeys,
    ContextKeys.layer.pipe(
      Layer.provideMerge(Services),
      Layer.provideMerge(layer)
    )
  ),
  "many new configurations": Effect.provide(
    manyNewConfigurations,
    Watching.pipe(Layer.provideMerge(layer))
  ),
  "many segments": Effect.provide(
    manySegments,
    Services.pipe(Layer.provideMerge(layer))
  ),
  "many versions with a key": Effect.provide(
    manyVersionsWithKey,
    ContextKeys.layer.pipe(
      Layer.provideMerge(Services),
      Layer.provideMerge(layer)
    )
  ),
});
