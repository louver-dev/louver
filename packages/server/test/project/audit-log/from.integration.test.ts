import { assert } from "@effect/vitest";
import { databaseAudit } from "@louver/server/audit";
import { AuditLog } from "@louver/server/audit-log";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { storeEntries } from "#test/setup/audit-entries.ts";
import { onEachDatabase } from "#test/setup/databases.ts";
import { Services, createProject } from "#test/setup/shop.ts";

onEachDatabase(Services.pipe(Layer.provide(databaseAudit)), (it) => {
  it.effect("begins at one change, but only in a log that has it", () =>
    Effect.gen(function* () {
      const log = yield* AuditLog;
      const { id: projectId } = yield* createProject;

      yield* storeEntries(projectId, ["ann", "bob", "ann", "bob"]);

      const [other] = yield* log.ofProject({ projectId });
      const { id: from } = yield* Effect.fromNullishOr(other);
      const { id: nextProject } = yield* createProject;

      yield* storeEntries(nextProject, ["ann", "bob", "ann", "bob"]);

      const actorIds = ["ann", "bob"];
      const ofNext = yield* log.ofProject({ actorIds, projectId: nextProject });
      const { id: second } = yield* Effect.fromNullishOr(ofNext[1]);
      const page = { from: second, projectId: nextProject };

      const found = yield* Effect.all(
        {
          everywhere: log.ofInstallation({ from }),
          inProject: log.ofProject(page),
          ofActors: log.ofProject({ ...page, actorIds }),
          ofAnotherActor: log.ofProject({ ...page, actorIds: ["bob"] }),
          ofNewerProject: log.ofProject({ from: second, projectId }),
          ofOlderProject: log.ofProject({ from, projectId: nextProject }),
        },
        { concurrency: 1 }
      );

      assert.strictEqual(found.everywhere[0]?.id, from);

      assert.deepStrictEqual(found.ofActors, Arr.drop(ofNext, 1));

      assert.deepStrictEqual(
        Arr.filter(found.inProject, ({ actorId }) => actorId !== null),
        found.ofActors
      );

      assert.deepStrictEqual(found.ofAnotherActor, []);

      assert.deepStrictEqual(found.ofNewerProject, []);

      assert.deepStrictEqual(found.ofOlderProject, []);
    })
  );
});
