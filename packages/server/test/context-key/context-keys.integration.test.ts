import { assert } from "@effect/vitest";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import { columnsWith } from "@louver/db/test-find-text";
import { Access } from "@louver/server/access";
import { Actor } from "@louver/server/actor";
import { databaseAudit, events } from "@louver/server/audit";
import { AuditLog } from "@louver/server/audit-log";
import { CallerSession } from "@louver/server/caller-session";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { ContextKeys } from "#server/context-key/context-keys.ts";
import {
  ada,
  addOlder,
  deleteAda,
  onlyAda,
  saveAll,
  unwanted,
  withAda,
  withoutAda,
} from "#test/setup/ada.ts";
import { onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  createProject,
  createShop,
  createTesters,
  outcomeOf,
  serving,
} from "#test/setup/shop.ts";

const deleteAsOlga = Effect.provideService(deleteAda, Actor, "olga");

const WithAudit = ContextKeys.layer.pipe(
  Layer.provideMerge(Services),
  Layer.provide(databaseAudit)
);

onSqlite(WithAudit, (it) => {
  it.effect("nothing in the database has a key after somebody deletes it", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;

      const { inProduction, inStaging, segmentInStaging } =
        yield* createTesters;

      yield* saveAll(inProduction, [withAda, serving("on")]);

      yield* saveAll(inStaging, [serving("on"), withAda]);

      yield* segments.saveConfig({
        ...segmentInStaging,
        config: onlyAda,
        expectedRevision: 0,
      });

      const before = yield* columnsWith(ada);

      yield* deleteAsOlga;

      const after = yield* columnsWith(ada);

      assert.deepStrictEqual(
        [before, after],
        [
          ["louver_flag_revisions.config", "louver_segment_revisions.config"],
          [],
        ]
      );

      const current = yield* flags.getConfig(inStaging);
      const members = yield* segments.getConfig(segmentInStaging);

      assert.deepStrictEqual(
        [current, members],
        [
          { config: withoutAda, revision: 3 },
          { config: { ...onlyAda, included: [] }, revision: 2 },
        ]
      );
    })
  );

  it.effect("the history and the log still show who changed what", () =>
    Effect.gen(function* () {
      const auditLog = yield* AuditLog;
      const flags = yield* Flags;
      const { inProduction, projectId, projectKey } = yield* createShop;

      const others = {
        ...serving("on"),
        targets: [{ keys: [`${ada}.au`], kind: "user", variant: "beta" }],
      };

      yield* saveAll(inProduction, [others, withAda, withAda]);

      const before = yield* flags.history(inProduction);

      yield* deleteAsOlga;

      const after = yield* flags.history(inProduction);

      assert.deepStrictEqual(
        Arr.map(after, ({ actorId, config, keyDeletedAt, revision }) => [
          revision,
          actorId,
          config,
          keyDeletedAt !== null,
        ]),
        [
          [4, "olga", withoutAda, false],
          [3, "ann", withoutAda, true],
          [2, "ann", withoutAda, true],
          [1, "ann", others, false],
        ]
      );

      assert.deepStrictEqual(
        Arr.map(Arr.drop(after, 1), ({ createdAt }) => createdAt),
        Arr.map(before, ({ createdAt }) => createdAt)
      );

      const [deleted, saved] = yield* auditLog.ofProject({ projectId });

      assert.deepStrictEqual(
        [deleted?.actorId, deleted?.event, saved?.event._tag],
        [
          "olga",
          events["contextKey.deleted"].make({
            projectId,
            flags: 1,
            key: projectKey,
            olderVersions: 1,
            segments: 0,
          }),
          "flagConfig.saved",
        ]
      );
    })
  );

  it.effect("a change after the search stops it, and nothing goes", () =>
    Effect.gen(function* () {
      const contextKeys = yield* ContextKeys;
      const flags = yield* Flags;

      yield* createProject;

      const { inProduction } = yield* createShop;

      yield* createProject;

      yield* saveAll(inProduction, [withAda]);

      const { state } = yield* contextKeys.search(unwanted);

      yield* flags.saveConfig({
        ...inProduction,
        config: withAda,
        expectedRevision: 1,
      });

      const outcome = yield* outcomeOf(
        contextKeys.delete({ ...unwanted, state })
      );

      const history = yield* flags.history(inProduction);

      assert.deepStrictEqual(
        [outcome, ...Arr.map(history, ({ config }) => config)],
        ["PlacesChanged", withAda, withAda]
      );
    })
  );
});

onSqlite(WithAudit, (it) => {
  it.effect(
    "it also deletes more older versions than one transaction changes",
    () =>
      Effect.gen(function* () {
        const auditLog = yield* AuditLog;
        const contextKeys = yield* ContextKeys;
        const { inProduction, projectId } = yield* createShop;

        yield* saveAll(inProduction, [serving("on")]);

        yield* addOlder(inProduction, Arr.replicate(withAda, 5020));

        const before = yield* contextKeys.search(unwanted);

        yield* deleteAsOlga;

        const after = yield* contextKeys.search(unwanted);
        const left = yield* columnsWith(`"${ada}"`);

        const log = yield* auditLog.ofProject({
          projectId,
          subjects: ["project"],
        });

        assert.deepStrictEqual(left, []);

        assert.notStrictEqual(after.state, before.state);

        assert.deepStrictEqual(
          Arr.map(log, ({ event }) =>
            "olderVersions" in event ? event.olderVersions : event._tag
          ),
          [1020, 2000, 2000, "project.created"]
        );
      })
  );

  it.effect("only an owner who is still signed in can do it", () =>
    Effect.gen(function* () {
      const contextKeys = yield* ContextKeys;
      const { projectId } = yield* createShop;
      const { state } = yield* contextKeys.search(unwanted);
      const search = outcomeOf(contextKeys.search(unwanted));
      const deletion = outcomeOf(contextKeys.delete({ ...unwanted, state }));

      const admin = {
        roles: Effect.succeed(new Map([[projectId, "admin"] as const])),
      };

      const outcomes = yield* Effect.all(
        [
          Effect.provideService(search, Access, admin),
          Effect.provideService(deletion, Access, admin),
          Effect.provideService(deletion, CallerSession, new Unauthorized()),
          deletion,
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(outcomes, [
        "Forbidden",
        "Forbidden",
        "Forbidden",
        "Success",
      ]);
    })
  );
});
