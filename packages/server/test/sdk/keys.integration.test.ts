import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { Environments } from "@louver/server/environments";
import { SdkKeys } from "@louver/server/sdk-keys";
import { Secrets } from "@louver/server/secrets";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { onEachDatabase } from "../setup/databases.ts";
import { Services, createShop, named, outcomeOf } from "../setup/shop.ts";

const { name } = named("backend");

const runMigration = Effect.fnUntraced(function* (
  migration: string,
  statement: string
) {
  const { addTables } = yield* Database;
  const added = { migrations: { [migration]: statement }, tables: {} };

  yield* addTables({ postgres: added, sqlite: added });
});

onEachDatabase(Services, (it) => {
  it.effect("a secret opens its environment until its key is deleted", () =>
    Effect.gen(function* () {
      const { authenticate, create, delete: remove, list } = yield* SdkKeys;
      const { inProduction, inStaging, projectId } = yield* createShop;

      const production = {
        environmentId: inProduction.environmentId,
        projectId,
      };

      const staging = { environmentId: inStaging.environmentId, projectId };

      const server = yield* create({ ...production, kind: "server", name });
      const client = yield* create({ ...production, kind: "client", name });
      const other = yield* create({ ...staging, kind: "server", name });

      const bothKeys = yield* list(production);

      assert.deepStrictEqual(bothKeys, [server.key, client.key]);

      const callers = yield* Effect.forEach(
        [server, client, other],
        ({ secret }) => authenticate(secret),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(callers, [
        {
          environmentId: production.environmentId,
          id: server.key.id,
          kind: "server",
        },
        {
          environmentId: production.environmentId,
          id: client.key.id,
          kind: "client",
        },
        {
          environmentId: staging.environmentId,
          id: other.key.id,
          kind: "server",
        },
      ]);

      yield* remove({ ...production, sdkKeyId: server.key.id });

      const remainingKeys = yield* list(production);

      assert.deepStrictEqual(remainingKeys, [client.key]);

      const outcomes = yield* Effect.forEach(
        [server, client],
        ({ secret }) => outcomeOf(authenticate(secret)),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(outcomes, ["SdkKeyRejected", "Success"]);
    })
  );

  it.effect.each(["server", "client"] as const)(
    "the secret of a %s key is only in the answer of its creation",
    (kind) =>
      Effect.gen(function* () {
        const { create } = yield* SdkKeys;
        const { hash } = yield* Secrets;
        const { select, tables } = yield* Database;
        const { inProduction, projectId } = yield* createShop;
        const { environmentId } = inProduction;

        const { key, secret } = yield* create({
          kind,
          environmentId,
          name,
          projectId,
        });

        const [stored] = yield* select()
          .from(tables.sdkKeys)
          .where(eq(tables.sdkKeys.id, key.id));

        const plain = Redacted.value(secret);
        const [, random = ""] = Str.split(plain, `louver_${kind}_`);

        assert.isNotEmpty(random);

        assert.strictEqual(key.lastCharacters, Str.slice(random, -4));

        assert.deepInclude(stored, { ...key, secretHash: yield* hash(plain) });

        assert.notInclude(
          Fn.pipe(stored ?? {}, Record.values, Arr.map(String), Arr.join(",")),
          random
        );
      }).pipe(Effect.provide(Secrets.layer))
  );

  it.effect("a deleted environment takes its keys along", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const { authenticate, create } = yield* SdkKeys;
      const { inProduction, projectId } = yield* createShop;

      const production = {
        environmentId: inProduction.environmentId,
        projectId,
      };

      const { secret } = yield* create({ ...production, kind: "server", name });

      yield* environments.delete(production);

      const outcome = yield* outcomeOf(authenticate(secret));

      assert.strictEqual(outcome, "SdkKeyRejected");
    })
  );

  it.effect("keys of different environments and projects never mix", () =>
    Effect.gen(function* () {
      const { authenticate, create, delete: remove, list } = yield* SdkKeys;
      const shop = yield* createShop;
      const other = yield* createShop;
      const { projectId } = shop;
      const { environmentId } = shop.inProduction;
      const elsewhere = { environmentId, projectId: other.projectId };

      const { key, secret } = yield* create({
        kind: "server",
        environmentId,
        name,
        projectId,
      });

      const sdkKeyId = key.id;
      const inStaging = { ...shop.inStaging, projectId, sdkKeyId };

      const outcomes = yield* Effect.all(
        [
          outcomeOf(list(elsewhere)),
          outcomeOf(create({ ...elsewhere, kind: "server", name })),
          outcomeOf(remove({ ...elsewhere, sdkKeyId })),
          outcomeOf(remove(inStaging)),
          outcomeOf(authenticate(secret)),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(outcomes, [
        "EnvironmentNotFound",
        "EnvironmentNotFound",
        "EnvironmentNotFound",
        "SdkKeyNotFound",
        "Success",
      ]);
    })
  );

  it.effect(
    "a deleted key ends its connection, even if the first check of it fails",
    () =>
      Effect.gen(function* () {
        const {
          authenticate,
          awaitDeletion,
          create,
          delete: remove,
        } = yield* SdkKeys;

        const { inProduction, projectId } = yield* createShop;

        const production = {
          environmentId: inProduction.environmentId,
          projectId,
        };

        const connected = yield* create({
          ...production,
          kind: "server",
          name,
        });

        const deleted = yield* create({ ...production, kind: "server", name });
        const connectedKey = yield* authenticate(connected.secret);
        const deletedKey = yield* authenticate(deleted.secret);

        yield* Effect.forkScoped(awaitDeletion(connectedKey), {
          startImmediately: true,
        });

        yield* remove({ ...production, sdkKeyId: deletedKey.id });

        yield* awaitDeletion(deletedKey);

        yield* runMigration(
          "louver_lose_keys",
          "ALTER TABLE louver_sdk_keys RENAME TO louver_lost_keys"
        );

        const connection = yield* Effect.forkScoped(awaitDeletion(deletedKey), {
          startImmediately: true,
        });

        yield* Effect.sleep("200 millis");

        yield* runMigration(
          "louver_restore_keys",
          "ALTER TABLE louver_lost_keys RENAME TO louver_sdk_keys"
        );

        const ended = yield* connection.pipe(
          Fiber.join,
          Effect.timeoutOption("3 seconds")
        );

        assert.isTrue(Option.isSome(ended));
      })
  );
});
