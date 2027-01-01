import type { EnvironmentId } from "@louver/contracts/id";
import { SdkKeyIdSchema } from "@louver/contracts/id";
import type { Forbidden } from "@louver/contracts/project/access";
import type { EnvironmentRefSchema } from "@louver/contracts/project/environment";
import { EnvironmentNotFound } from "@louver/contracts/project/environment";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import type {
  AuthenticatedKeySchema,
  SdkKeyRefSchema,
  SdkKeySchema,
} from "@louver/contracts/sdk/key";
import { SdkKeyNotFound } from "@louver/contracts/sdk/key";
import type { SdkSecret } from "@louver/contracts/sdk/secret";
import { SdkKeyRejected, SdkSecretSchema } from "@louver/contracts/sdk/secret";
import { ChangeSignal } from "@louver/db/change-signal";
import { Database } from "@louver/db/database";
import { and, eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Stream from "effect/Stream";

import { Audit, events } from "#server/audit/audit.ts";
import { ProjectRows } from "#server/project/rows.ts";
import { Secrets } from "#server/secret/secrets.ts";
import { retryRead, watchChanges } from "#server/watch/watch-changes.ts";

type EnvironmentMissing = EnvironmentNotFound | ProjectNotFound;

export class SdkKeys extends Context.Service<
  SdkKeys,
  {
    /** Creates a key and returns its secret. The database stores only a hash, so nobody can read the secret again. */
    readonly create: (
      input: typeof EnvironmentRefSchema.Type &
        Pick<typeof SdkKeySchema.Type, "kind" | "name">
    ) => Effect.Effect<
      { readonly key: typeof SdkKeySchema.Type; readonly secret: SdkSecret },
      EnvironmentMissing | Forbidden
    >;
    readonly delete: (
      key: typeof SdkKeyRefSchema.Type
    ) => Effect.Effect<void, EnvironmentMissing | Forbidden | SdkKeyNotFound>;
    readonly authenticate: (
      secret: SdkSecret
    ) => Effect.Effect<typeof AuthenticatedKeySchema.Type, SdkKeyRejected>;
    /** Waits until somebody deletes the key. */
    readonly awaitDeletion: (
      key: typeof AuthenticatedKeySchema.Type
    ) => Effect.Effect<void>;
  }
>()("@louver/server/sdk/keys/SdkKeys") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const signal = yield* ChangeSignal;
      const secrets = yield* Secrets;
      const { uuidV7 } = yield* SecureRandom.SecureRandom;
      const { writeProject } = yield* ProjectRows;
      const { environments, sdkKeys } = db.tables;

      const environmentKeyOf = Effect.fnUntraced(function* ({
        environmentId,
        projectId,
      }: typeof EnvironmentRefSchema.Type) {
        const [environment] = yield* db
          .select({ key: environments.key })
          .from(environments)
          .where(
            and(
              eq(environments.id, environmentId),
              eq(environments.projectId, projectId)
            )
          );

        return (
          environment?.key ??
          (yield* new EnvironmentNotFound({ environmentId }))
        );
      });

      const deleteKey = Effect.fnUntraced(function* ({
        environmentId,
        sdkKeyId,
      }: typeof SdkKeyRefSchema.Type) {
        const [deleted] = yield* db
          .delete(sdkKeys)
          .where(
            and(
              eq(sdkKeys.id, sdkKeyId),
              eq(sdkKeys.environmentId, environmentId)
            )
          )
          .returning({
            kind: sdkKeys.kind,
            lastCharacters: sdkKeys.lastCharacters,
          });

        return deleted ?? (yield* new SdkKeyNotFound({ sdkKeyId }));
      });

      const isDeleted = (id: (typeof AuthenticatedKeySchema.Type)["id"]) =>
        db
          .select({ id: sdkKeys.id })
          .from(sdkKeys)
          .where(eq(sdkKeys.id, id))
          .pipe(
            Effect.map((rows) => rows.length === 0),
            retryRead,
            Effect.annotateLogs({ id })
          );

      const existingKeys = yield* watchChanges({
        isSame: () => false,
        read: (environmentId: EnvironmentId) =>
          Effect.map(
            db
              .select({ id: sdkKeys.id })
              .from(sdkKeys)
              .where(eq(sdkKeys.environmentId, environmentId)),
            (rows) => new Set(Arr.map(rows, ({ id }) => id))
          ),
      });

      return SdkKeys.of({
        create: Effect.fn("SdkKeys.create")(function* ({
          kind,
          name,
          ...environment
        }) {
          const { lastCharacters, secret, secretHash } =
            yield* secrets.create(kind);

          return yield* writeProject(
            environment.projectId,
            "admin",
            Effect.gen(function* () {
              const environmentKey = yield* environmentKeyOf(environment);

              const uuid = yield* uuidV7();

              const key = {
                createdAt: yield* DateTime.nowAsDate,
                environmentId: environment.environmentId,
                id: SdkKeyIdSchema.make(uuid),
                kind,
                lastCharacters,
                name,
              };

              yield* db.insert(sdkKeys).values({ ...key, secretHash });

              yield* audit.record(
                events["sdkKey.created"].make({
                  ...environment,
                  environmentKey,
                  kind,
                  lastCharacters,
                  sdkKeyId: key.id,
                })
              );

              return { key, secret: SdkSecretSchema.make(secret) };
            })
          );
        }),

        delete: Effect.fn("SdkKeys.delete")((ref) =>
          writeProject(
            ref.projectId,
            "admin",
            Effect.gen(function* () {
              const environmentKey = yield* environmentKeyOf(ref);
              const deleted = yield* deleteKey(ref);

              yield* signal.announce([ref.environmentId]);

              return yield* audit.record(
                events["sdkKey.deleted"].make({
                  ...ref,
                  ...deleted,
                  environmentKey,
                })
              );
            })
          )
        ),

        authenticate: Effect.fn("SdkKeys.authenticate")(function* (secret) {
          const secretHash = yield* secrets.hash(Redacted.value(secret));

          const [key] = yield* db
            .select({
              environmentId: sdkKeys.environmentId,
              id: sdkKeys.id,
              kind: sdkKeys.kind,
            })
            .from(sdkKeys)
            .where(eq(sdkKeys.secretHash, secretHash))
            .pipe(Effect.orDie);

          return key ?? (yield* new SdkKeyRejected());
        }),

        awaitDeletion: ({ environmentId, id }) =>
          existingKeys(environmentId).pipe(
            Stream.filter((ids) => !ids.has(id)),
            Stream.filterEffect(() => isDeleted(id)),
            Stream.take(1),
            Stream.runDrain
          ),
      });
    })
  ).pipe(
    Layer.provide([
      ProjectRows.layer,
      Secrets.layer,
      SecureRandom.layerWebCrypto,
    ])
  );
}
