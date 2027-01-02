import { assert } from "@effect/vitest";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import { columnsWith } from "@louver/db/test-find-text";
import type { ProjectRoles } from "@louver/server/access";
import { Access } from "@louver/server/access";
import { Audit, databaseAudit } from "@louver/server/audit";
import { AuditLog } from "@louver/server/audit-log";
import { CallerSession } from "@louver/server/caller-session";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as MutableRef from "effect/MutableRef";
import * as Str from "effect/String";

import { ContextKeys } from "#server/context-key/context-keys.ts";
import {
  ada,
  addOlder,
  deleteAda,
  inSecondStep,
  isOneOf,
  moreThanOneStep,
  onlyAda,
  saveAll,
  servingBeta,
  unwanted,
  withAda,
} from "#test/setup/ada.ts";
import { onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  checkout,
  createTesters,
  isDefect,
  named,
  outcomeOf,
  serving,
} from "#test/setup/shop.ts";

const WithAudit = ContextKeys.layer.pipe(
  Layer.provideMerge(Services),
  Layer.provide(databaseAudit)
);

onSqlite(WithAudit, (it) => {
  it.effect.each([
    {
      reason: "is not signed in any more",
      rights: "everything" as const,
      session: new Unauthorized(),
    },
    {
      reason: "is not an owner any more",
      rights: new Map<never, never>(),
      session: Effect.void,
    },
  ])(
    "ends after a step if the person $reason, and says what it did",
    ({ rights, session }) =>
      Effect.gen(function* () {
        const auditLog = yield* AuditLog;
        const contextKeys = yield* ContextKeys;
        const { inProduction, projectId } = yield* createTesters;

        yield* saveAll(inProduction, [serving("on")]);

        yield* addOlder(inProduction, moreThanOneStep);

        const roles = MutableRef.make<"everything" | ProjectRoles>(
          "everything"
        );

        const signOut = yield* inSecondStep(
          Effect.suspend(() => {
            MutableRef.set(roles, rights);

            return session;
          })
        );

        const outcome = yield* deleteAda.pipe(
          outcomeOf,
          Effect.provideService(Access, {
            roles: Effect.sync(() => MutableRef.get(roles)),
          }),
          Effect.provideService(CallerSession, signOut)
        );

        const [last] = yield* auditLog.ofProject({ projectId });

        const { things } = yield* contextKeys.search(unwanted);

        yield* deleteAda;

        assert.strictEqual(outcome, "Forbidden");

        assert.deepInclude(last?.event, { olderVersions: 2000 });

        assert.deepStrictEqual(
          Arr.map(things, ({ olderVersions }) => olderVersions),
          [1]
        );
      })
  );

  it.effect(
    "does not change what others save for the first time meanwhile",
    () =>
      Effect.gen(function* () {
        const contextKeys = yield* ContextKeys;
        const flags = yield* Flags;
        const { inProduction, inStaging, projectId } = yield* createTesters;
        const added = { ...checkout, ...named("added"), projectId };

        yield* saveAll(inProduction, [serving("on"), serving("on")]);

        yield* addOlder(inProduction, moreThanOneStep);

        const { id: flagId } = yield* flags.create(added);

        yield* saveAll({ ...inProduction, flagId }, [serving("on")]);

        const session = yield* inSecondStep(
          Effect.gen(function* () {
            yield* flags.delete({ flagId, projectId });

            const again = yield* flags.create(added);

            yield* Effect.forEach(
              [{ ...inProduction, flagId: again.id }, inStaging],
              (ref) => saveAll(ref, [withAda, serving("on")]),
              { concurrency: 1 }
            );
          }).pipe(Effect.orDie)
        );

        const { isGone } = yield* Effect.provideService(
          deleteAda,
          CallerSession,
          session
        );

        const { things } = yield* contextKeys.search(unwanted);

        yield* deleteAda;

        assert.deepStrictEqual(
          [isGone, ...Arr.map(things, ({ olderVersions }) => olderVersions)],
          [false, 1, 1]
        );
      })
  );

  it.effect("changes at most about 32 MiB in one step", () =>
    Effect.gen(function* () {
      const auditLog = yield* AuditLog;
      const { inProduction, projectId } = yield* createTesters;
      const almostOneMebibyte = Str.repeat(500_000)("ü");

      const large = {
        ...withAda,
        rules: [servingBeta("large", isOneOf("email", ada, almostOneMebibyte))],
      };

      yield* saveAll(inProduction, [serving("on")]);

      yield* addOlder(inProduction, Arr.replicate(large, 40));

      yield* deleteAda;

      const log = yield* auditLog.ofProject({
        projectId,
        subjects: ["project"],
      });

      assert.deepStrictEqual(
        Arr.flatMap(log, ({ event }) =>
          "olderVersions" in event ? [event.olderVersions] : []
        ),
        [6, 34]
      );
    })
  );

  it.effect("goes on if the person closes the page", () =>
    Effect.gen(function* () {
      const { inProduction } = yield* createTesters;
      const started = yield* Deferred.make<undefined>();

      yield* saveAll(inProduction, [serving("on")]);

      yield* addOlder(inProduction, moreThanOneStep);

      const page = yield* deleteAda.pipe(
        Effect.provideService(
          CallerSession,
          started.pipe(Deferred.succeed(undefined), Effect.asVoid)
        ),
        Effect.forkChild
      );

      yield* Deferred.await(started);

      yield* Fiber.interrupt(page);

      const left = yield* columnsWith(ada).pipe(
        Effect.repeat({ until: Arr.isReadonlyArrayEmpty }),
        Effect.timeout("4 seconds")
      );

      assert.deepStrictEqual(left, []);
    })
  );
});

const WithFullDisk = ContextKeys.layer.pipe(
  Layer.provideMerge(Services),
  Layer.provide(
    Layer.succeed(Audit, {
      record: ({ _tag }) =>
        _tag === "contextKey.deleted"
          ? Effect.die("no space left")
          : Effect.void,
    })
  )
);

onSqlite(WithFullDisk, (it) => {
  it.effect("changes nothing if the first step fails at its end", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { inProduction, segmentInProduction } = yield* createTesters;

      yield* saveAll(inProduction, [withAda, withAda]);

      yield* segments.saveConfig({
        ...segmentInProduction,
        config: onlyAda,
        expectedRevision: 0,
      });

      const hasDied = yield* isDefect(deleteAda);
      const history = yield* flags.history(inProduction);
      const members = yield* segments.getConfig(segmentInProduction);

      assert.isTrue(hasDied);

      assert.deepStrictEqual(
        Arr.map(history, ({ config, keyDeletedAt }) => [config, keyDeletedAt]),
        [
          [withAda, null],
          [withAda, null],
        ]
      );

      assert.deepStrictEqual(members, { config: onlyAda, revision: 1 });
    })
  );
});
