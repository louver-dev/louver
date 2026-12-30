import { assert } from "@effect/vitest";
import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import { ForgottenSchema } from "@louver/contracts/flag/live-parts";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import { Database } from "@louver/db/database";
import { Access } from "@louver/server/access";
import { CallerSession, LiveFlags } from "@louver/server/live-flags";
import { Segments } from "@louver/server/segments";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import { onSqlite } from "#test/setup/databases.ts";
import { createShop, editFlag, testers } from "#test/setup/shop.ts";
import { Watching, firstOf } from "#test/setup/watched-lists.ts";

const { Changed, ProjectChanged } = LiveFlagsSchema.cases;

onSqlite(Watching, (it) => {
  it.effect("loads nothing for somebody without a role or a session", () =>
    Effect.gen(function* () {
      const { snapshot } = yield* LiveFlags;
      const { projectId } = yield* createShop;
      const loading = snapshot({ part: "flags", projectId });

      const withoutRole = yield* loading.pipe(
        Effect.provideService(Access, { roles: Effect.succeed(new Map()) }),
        Effect.flip
      );

      const withoutSession = yield* loading.pipe(
        Effect.provideService(CallerSession, Effect.fail(new Unauthorized())),
        Effect.flip
      );

      assert.deepStrictEqual(
        [withoutRole._tag, withoutSession._tag],
        ["ProjectNotFound", "Unauthorized"]
      );
    })
  );

  it.effect("says which version it forgot, and goes on with the rest", () =>
    Effect.gen(function* () {
      const { snapshot, watch } = yield* LiveFlags;
      const segments = yield* Segments;
      const { flag, projectId } = yield* createShop;
      const { version } = yield* snapshot({ part: "flags", projectId });

      const elements = yield* watch({
        parts: [
          { part: "segments", version: "forgotten" },
          { part: "flags", version },
        ],
        projectId,
      }).pipe(Stream.toQueue({ capacity: "unbounded" }));

      const first = yield* Queue.takeN(elements, 2);

      assert.sameDeepMembers(first, [
        Changed.make({ deleted: [], flags: [], version }),
        ForgottenSchema.make({ part: "segments" }),
      ]);

      yield* segments.create({ ...testers, projectId });

      yield* editFlag({ flagId: flag.id, projectId }, { tags: ["new"] });

      const next = yield* Queue.take(elements);

      assert.strictEqual(next._tag, "Changed");
    })
  );

  it.effect("sends the version at the start and after each change", () =>
    Effect.gen(function* () {
      const { watch } = yield* LiveFlags;
      const { select, tables } = yield* Database;
      const { projects } = tables;
      const segments = yield* Segments;
      const { flag, projectId } = yield* createShop;

      const elements = yield* watch({
        parts: [{ part: "project", version: "old" }],
        projectId,
      }).pipe(Stream.toQueue({ capacity: "unbounded" }));

      const isCurrent = Effect.gen(function* () {
        const element = yield* Queue.take(elements);

        const [project] = yield* select({ version: projects.versionId })
          .from(projects)
          .where(eq(projects.id, projectId));

        return Equal.equals(
          element,
          ProjectChanged.make({ version: project?.version ?? "" })
        );
      });

      const atStart = yield* isCurrent;

      yield* segments.create({ ...testers, projectId });

      const afterSegment = yield* isCurrent;

      yield* editFlag({ flagId: flag.id, projectId }, { tags: ["new"] });

      const afterFlag = yield* isCurrent;

      assert.deepStrictEqual(
        [atStart, afterSegment, afterFlag],
        [true, true, true]
      );
    })
  );

  it.effect("a server that has just started knows an unchanged version", () =>
    Effect.gen(function* () {
      const { projectId } = yield* createShop;

      const { snapshot } = yield* LiveFlags;
      const { version } = yield* snapshot({ part: "flags", projectId });

      const afterRestart = yield* Effect.gen(function* () {
        const { watch } = yield* LiveFlags;

        return yield* firstOf(
          watch({ parts: [{ part: "flags", version }], projectId })
        );
      }).pipe(Effect.provide(LiveFlags.layer, { local: true }));

      assert.deepStrictEqual(
        afterRestart,
        Changed.make({ deleted: [], flags: [], version })
      );
    })
  );
});
