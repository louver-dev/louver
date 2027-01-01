import { assert, it } from "@effect/vitest";
import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import { Database } from "@louver/db/database";
import { layerFromFile } from "@louver/db/test-node";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";

import { DailyCleanUp } from "#auth/daily-clean-up.ts";

it.effect("the daily clean-up deletes attributes that no app has", () =>
  Effect.gen(function* () {
    const db = yield* Database;
    const { run } = yield* DailyCleanUp;
    const { attributes, projects } = db.tables;
    const projectId = ProjectIdSchema.make(SecureRandom.uuidV7Unsafe());

    yield* db.insert(projects).values({
      createdAt: yield* DateTime.nowAsDate,
      id: projectId,
      key: EntityKeySchema.make("shop"),
      name: NameSchema.make("Shop"),
    });

    yield* db.insert(attributes).values({
      projectId,
      attribute: "plan",
      kind: "user",
      lastSentAt: yield* DateTime.nowAsDate,
      type: "text",
      value: "",
    });

    yield* TestClock.adjust("29 days");

    yield* run;

    yield* TestClock.adjust("1 minute");

    const early = yield* db.$count(attributes);

    yield* TestClock.adjust("2 days");

    yield* run;

    yield* TestClock.adjust("1 minute");

    const late = yield* db.$count(attributes);

    assert.deepStrictEqual([early, late], [1, 0]);
  }).pipe(
    Effect.provide(
      DailyCleanUp.layer({ wakeAt: () => Effect.void }).pipe(
        Layer.provideMerge(layerFromFile(":memory:"))
      )
    )
  )
);
