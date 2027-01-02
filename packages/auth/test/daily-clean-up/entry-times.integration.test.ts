import { assert, it } from "@effect/vitest";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { layerFromFile } from "@louver/db/test-node";
import { Audit, databaseAudit, events } from "@louver/server/audit";
import { checkout, named, serving } from "@louver/server/test-shop";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";

import { DailyCleanUp } from "#auth/daily-clean-up.ts";
import { Owner } from "#test/setup/installation.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";

const Services = Layer.mergeAll(
  DailyCleanUp.layer({ wakeAt: () => Effect.void }),
  InstallationWithOwner
).pipe(
  Layer.provideMerge(databaseAudit),
  Layer.provideMerge(layerFromFile(":memory:"))
);

it.effect("one clean-up deletes every sign-in that is too old", () =>
  Effect.gen(function* () {
    const { record } = yield* Audit;
    const db = yield* Database;
    const { run } = yield* DailyCleanUp;

    const signedIn = events["user.signedIn"].make({
      method: "password",
      userId: UserIdSchema.make("mira"),
    });

    const { auditEvents } = db.tables;
    const signIns = db.$count(auditEvents, eq(auditEvents.subject, "signIn"));

    yield* Effect.replicateEffect(record(signedIn), 250);

    const before = yield* signIns;

    yield* TestClock.adjust("91 days");

    yield* run;

    yield* TestClock.adjust("1 minute");

    const after = yield* signIns;

    assert.deepStrictEqual([before, after], [251, 0]);
  }).pipe(Effect.provide(Services))
);

it.effect("a flag keeps its history when its old entries are deleted", () =>
  Effect.gen(function* () {
    const db = yield* Database;
    const { run } = yield* DailyCleanUp;
    const { rpc, signIn, user } = yield* Owner;

    const { id: projectId } = yield* rpc("projects.create", named("shop"));

    const { id: environmentId } = yield* rpc("environments.create", {
      ...named("production"),
      projectId,
    });

    const { id: flagId } = yield* rpc("flags.create", {
      ...checkout,
      projectId,
    });

    const flag = { environmentId, flagId, projectId };

    yield* rpc("flags.saveConfig", {
      ...flag,
      config: serving("on"),
      expectedRevision: 0,
    });

    yield* rpc("auditLog.setTimes", {
      others: "30 days",
      signIns: "forever",
    });

    yield* TestClock.adjust("31 days");

    yield* run;

    yield* TestClock.adjust("1 minute");

    yield* signIn(user.email);

    const entries = yield* db.select().from(db.tables.auditEvents);
    const history = yield* rpc("flags.history", flag);

    assert.deepStrictEqual(
      Arr.dedupe(Arr.map(entries, ({ subject }) => subject)),
      ["signIn"]
    );

    assert.deepStrictEqual(
      Arr.map(history, ({ actorName }) => actorName),
      [user.name]
    );
  }).pipe(Effect.provide(Services))
);
