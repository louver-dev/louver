import { assert } from "@effect/vitest";
import {
  EnvironmentIdSchema,
  ProjectIdSchema,
  SdkKeyIdSchema,
} from "@louver/contracts/id";
import { SdkSecretSchema } from "@louver/contracts/sdk-secret";
import { Database } from "@louver/db/database";
import { Environments } from "@louver/server/environments";
import { SdkKeys } from "@louver/server/sdk-keys";
import { eq } from "drizzle-orm";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { onEachDatabase } from "../setup/databases.ts";
import {
  Services,
  createShop,
  named,
  newId,
  outcomeOf,
} from "../setup/shop.ts";

const { name } = named("backend");

const sha256 = (text: string) =>
  Effect.flatMap(Digest.Digest, ({ digestHex }) =>
    digestHex(Digest.sha256, new TextEncoder().encode(text))
  ).pipe(Effect.provide(Digest.layerWebCrypto));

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

  it.effect.each(["server", "client"] as const)(
    "the secret of a %s key is only in the answer of its creation",
    (kind) =>
      Effect.gen(function* () {
        const { create } = yield* SdkKeys;
        const { select, tables } = yield* Database;
        const { inProduction, projectId } = yield* createShop;
        const { environmentId } = inProduction;

        const { key, secret } = yield* create({
          environmentId,
          kind,
          name,
          projectId,
        });

        const rows = yield* select()
          .from(tables.sdkKeys)
          .where(eq(tables.sdkKeys.id, key.id));

        const plain = Redacted.value(secret);
        const prefix = `louver_${kind}_`;

        assert.isTrue(plain.startsWith(prefix));
        assert.match(plain.slice(prefix.length), /^[\w-]{43}$/u);
        assert.strictEqual(key.lastCharacters, plain.slice(-4));
        assert.deepStrictEqual(
          rows.map(({ secretHash }) => secretHash),
          [yield* sha256(plain)]
        );
        assert.notInclude(
          Object.values({ ...rows[0], ...key })
            .map(String)
            .join(","),
          plain.slice(prefix.length)
        );
      })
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

      assert.strictEqual(
        yield* outcomeOf(authenticate(secret)),
        "SdkKeyRejected"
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
      const missing = EnvironmentIdSchema.make(yield* newId);

      const nowhere = {
        environmentId,
        projectId: ProjectIdSchema.make(yield* newId),
      };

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
            outcomeOf(create({ ...nowhere, kind: "server", name })),
            outcomeOf(remove({ ...nowhere, sdkKeyId })),
            outcomeOf(list(elsewhere)),
            outcomeOf(create({ ...elsewhere, kind: "server", name })),
            outcomeOf(remove({ ...elsewhere, sdkKeyId })),
            outcomeOf(list({ environmentId: missing, projectId })),
            outcomeOf(remove(inStaging)),
            outcomeOf(
              remove({
                environmentId,
                projectId,
                sdkKeyId: SdkKeyIdSchema.make(yield* newId),
              })
            ),
            outcomeOf(
              authenticate(
                SdkSecretSchema.make(
                  Redacted.make(`louver_server_${"a".repeat(43)}`)
                )
              )
            ),
            outcomeOf(authenticate(secret)),
          ],
          { concurrency: 1 }
        ),
        [
          "ProjectNotFound",
          "ProjectNotFound",
          "EnvironmentNotFound",
          "EnvironmentNotFound",
          "EnvironmentNotFound",
          "EnvironmentNotFound",
          "SdkKeyNotFound",
          "SdkKeyNotFound",
          "SdkKeyRejected",
          "Success",
        ]
      );
    })
  );
});
