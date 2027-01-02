import { assert } from "@effect/vitest";
import { columnsWith } from "@louver/db/test-find-text";
import { databaseAudit } from "@louver/server/audit";
import { AuditLog } from "@louver/server/audit-log";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { ContextKeys } from "#server/context-key/context-keys.ts";
import {
  ada,
  isOneOf,
  onlyAda,
  saveAll,
  servingBeta,
  unwanted,
  withAda,
} from "#test/setup/ada.ts";
import { onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  createShop,
  createTesters,
  outcomeOf,
  serving,
} from "#test/setup/shop.ts";

const WithAudit = ContextKeys.layer.pipe(
  Layer.provideMerge(Services),
  Layer.provide(databaseAudit)
);

const deleteKey = Effect.fnUntraced(function* (
  key: Parameters<ContextKeys["Service"]["search"]>[0]
) {
  const contextKeys = yield* ContextKeys;
  const { state } = yield* contextKeys.search(key);

  return yield* contextKeys.delete({ ...key, state });
});

onSqlite(WithAudit, (it) => {
  it.effect(
    "a team with the same id stays, and an attribute that is not meant",
    () =>
      Effect.gen(function* () {
        const flags = yield* Flags;
        const { inProduction } = yield* createShop;
        const teams = { keys: ["4711"], kind: "team", variant: "beta" };

        const seats = {
          ...isOneOf("email", "4711"),
          kind: "team",
        };

        yield* saveAll(inProduction, [
          {
            ...serving("on"),
            rules: [
              servingBeta("email", isOneOf("email", "4711")),
              servingBeta("seats", isOneOf("seats", "4711")),
              servingBeta("team", seats),
            ],
            targets: [teams, { ...teams, kind: "user" }],
          },
        ]);

        yield* deleteKey({
          attributes: [{ attribute: "email", kind: "user" }],
          key: "4711",
          kind: "user",
        });

        const { config } = yield* flags.getConfig(inProduction);

        assert.deepStrictEqual(config, {
          ...serving("on"),
          rules: [
            servingBeta("seats", isOneOf("seats", "4711")),
            servingBeta("team", seats),
          ],
          targets: [teams],
        });
      })
  );

  it.effect.each([
    { found: "47110815", key: "47110815" },
    {
      found: String.raw`o\"neil\\@example.com`,
      key: String.raw`o"neil\@example.com`,
    },
    { found: "ZOË@example.com", key: "ZOË@example.com" },
    { found: '"rule"', key: "rule" },
    { found: "10%_", key: "10%_" },
  ])(
    "$key is nowhere, also not as a number or in the id of a rule",
    ({ found, key }) =>
      Effect.gen(function* () {
        const { inProduction } = yield* createShop;

        const asNumber = {
          ...isOneOf("id"),
          test: { operator: "in", values: [47_110_815, 8] },
        } as const;

        const config = {
          ...serving("on"),
          rules: [
            servingBeta(key, isOneOf("email", key, "grace@example.com")),
            servingBeta("rule1", asNumber),
          ],
          targets: [{ keys: [key, "grace"], kind: "user", variant: "beta" }],
        };

        yield* saveAll(inProduction, [config, config]);

        const end = yield* deleteKey({ ...unwanted, key });
        const left = yield* columnsWith(found);

        yield* deleteKey({ ...unwanted, key: "47110815" });

        assert.deepStrictEqual([end, left], [{ isGone: true }, []]);
      })
  );

  it.effect("each project logs only what it lost", () =>
    Effect.gen(function* () {
      const auditLog = yield* AuditLog;
      const segments = yield* Segments;
      const one = yield* createShop;
      const two = yield* createTesters;
      const unaffected = yield* createShop;

      yield* saveAll(one.inProduction, [withAda, withAda]);

      yield* segments.saveConfig({
        ...two.segmentInStaging,
        config: onlyAda,
        expectedRevision: 0,
      });

      yield* deleteKey(unwanted);

      const [now, ...older] = yield* segments.history(two.segmentInStaging);

      const logs = yield* Effect.forEach(
        [one, two, unaffected],
        ({ projectId }) => auditLog.ofProject({ projectId }),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(
        Arr.flatMap(logs, (log) =>
          Arr.map(Arr.take(log, 1), ({ event }) =>
            "olderVersions" in event
              ? [event.flags, event.segments, event.olderVersions]
              : event._tag
          )
        ),
        [[1, 0, 1], [0, 1, 0], "flag.created"]
      );

      assert.deepStrictEqual(
        Arr.map([now, ...older], (version) => version?.keyDeletedAt !== null),
        [false, true]
      );
    })
  );

  it.effect("a search for something else does not allow to delete", () =>
    Effect.gen(function* () {
      const contextKeys = yield* ContextKeys;
      const { inProduction } = yield* createShop;

      yield* saveAll(inProduction, [withAda]);

      const states = yield* Effect.forEach(
        [
          { ...unwanted, key: "grace" },
          { ...unwanted, kind: "team" },
          { ...unwanted, attributes: [] },
        ],
        (other) => contextKeys.search(other),
        { concurrency: 1 }
      );

      const outcomes = yield* Effect.forEach(
        states,
        ({ state }) => outcomeOf(contextKeys.delete({ ...unwanted, state })),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(outcomes, [
        "PlacesChanged",
        "PlacesChanged",
        "PlacesChanged",
      ]);

      yield* deleteKey(unwanted);

      const left = yield* columnsWith(ada);

      assert.deepStrictEqual(left, []);
    })
  );
});
