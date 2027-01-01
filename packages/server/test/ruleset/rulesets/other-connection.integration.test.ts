import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { layerFromFile } from "@louver/db/test-node";
import { newFile } from "@louver/db/test-sqlite";
import { Flags } from "@louver/server/flags";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as TestClock from "effect/testing/TestClock";
import { createTrace } from "vitest-spock";

import { Services, createShop, serving } from "#test/setup/shop.ts";
import { versionsOf } from "#test/setup/versions.ts";

const nextOf = (versions: Queue.Queue<number>) =>
  Queue.take(versions).pipe(
    Effect.timeoutOrElse({
      duration: "3 seconds",
      orElse: () => Effect.die("The listener got no new version"),
    }),
    TestClock.withLive
  );

it.effect("changes of another connection follow the model", () =>
  Effect.gen(function* () {
    const file = yield* newFile;

    const openFile = Services.pipe(
      Layer.provide(layerFromFile(file)),
      Layer.fresh,
      Layer.build
    );

    const reader = yield* openFile;
    const writer = yield* openFile;

    const { inProduction } = yield* Effect.provideContext(createShop, writer);

    const save = Effect.fnUntraced(function* (expectedRevision: number) {
      const flags = yield* Flags;

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("beta"),
        expectedRevision,
      });
    }, Effect.provideContext(writer));

    const startToListen = versionsOf(inProduction.environmentId).pipe(
      Effect.provideContext(reader)
    );

    const { first, second } = yield* Effect.gen(function* () {
      const versions = yield* startToListen;
      const start = yield* nextOf(versions);

      yield* save(0);

      yield* TestClock.adjust("1 second");

      return { first: start, second: yield* nextOf(versions) };
    }).pipe(Effect.scoped);

    yield* save(1);

    const versions = yield* startToListen;
    const third = yield* nextOf(versions);

    const trace = createTrace({ served: 0, version: 0 })
      .step("read", { served: 0 })
      .step("commit", { version: 1 })
      .step("read", { served: second - first })
      .step("stop_listening", {})
      .step("commit", { version: 2 })
      .step("read", { served: third - first });

    yield* Effect.promise(() =>
      expect(trace).toConformTo("spec/change-signal.spock", {
        maxStutters: 0,
        model: "signal",
        requireActions: ["commit", "stop_listening", "read"],
        requireFields: ["served", "version"],
      })
    );
  }).pipe(Effect.provide(NodeServices.layer))
);
