import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { SdkKeys } from "@louver/server/sdk-keys";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { onEachDatabase } from "../setup/databases.ts";
import { Services, createShop, named, outcomeOf } from "../setup/shop.ts";

const { name } = named("backend");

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

      assert.deepStrictEqual(yield* list(production), [server.key, client.key]);
      assert.deepStrictEqual(
        yield* Effect.forEach(
          [server, client, other],
          ({ secret }) => authenticate(secret),
          { concurrency: 1 }
        ),
        [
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
        ]
      );

      yield* remove({ ...production, sdkKeyId: server.key.id });

      assert.deepStrictEqual(yield* list(production), [client.key]);
      assert.deepStrictEqual(
        yield* Effect.forEach(
          [server, client],
          ({ secret }) => outcomeOf(authenticate(secret)),
          { concurrency: 1 }
        ),
        ["SdkKeyRejected", "Success"]
      );
    })
  );

  it.effect("a secret is only in the answer of its creation", () =>
    Effect.gen(function* () {
      const { create } = yield* SdkKeys;
      const { select, tables } = yield* Database;
      const { inProduction, projectId } = yield* createShop;
      const { environmentId } = inProduction;

      const { key, secret } = yield* create({
        kind: "client",
        environmentId,
        name,
        projectId,
      });

      const [stored] = yield* select()
        .from(tables.sdkKeys)
        .where(eq(tables.sdkKeys.id, key.id));

      const [, random = ""] = Redacted.value(secret).split("louver_client_");

      assert.isTrue(random.endsWith(key.lastCharacters));
      assert.deepInclude(stored, key);
      assert.isNotEmpty(random);
      assert.notInclude(
        Object.values(stored ?? {})
          .map(String)
          .join(","),
        random
      );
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

      assert.deepStrictEqual(
        yield* Effect.all(
          [
            outcomeOf(list(elsewhere)),
            outcomeOf(create({ ...elsewhere, kind: "server", name })),
            outcomeOf(remove({ ...elsewhere, sdkKeyId })),
            outcomeOf(remove(inStaging)),
            outcomeOf(authenticate(secret)),
          ],
          { concurrency: 1 }
        ),
        [
          "EnvironmentNotFound",
          "EnvironmentNotFound",
          "EnvironmentNotFound",
          "SdkKeyNotFound",
          "Success",
        ]
      );
    })
  );
});
