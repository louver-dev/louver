import { assert, it } from "@effect/vitest";
import { Management } from "@louver/effect/management";
import { shortTurns } from "@louver/server/test-trace";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { App } from "#test/setup/shop.ts";

it.live("calls at the same time share one new environment", () =>
  Effect.gen(function* () {
    const { environmentByKey } = yield* Management;
    const find = environmentByKey({ environment: "staging", project: "blog" });

    const found = yield* Effect.all([find, find, find, find], {
      concurrency: "unbounded",
    });

    const ids = new Set(Arr.map(found, ({ environmentId }) => environmentId));

    assert.strictEqual(ids.size, 1);
  }).pipe(Effect.provide(Layer.provideMerge(App, shortTurns)))
);
