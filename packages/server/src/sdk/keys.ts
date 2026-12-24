import type { Forbidden } from "@louver/contracts/access";
import type { EnvironmentRefSchema } from "@louver/contracts/environment";
import { EnvironmentNotFound } from "@louver/contracts/environment";
import { SdkKeyIdSchema } from "@louver/contracts/id";
import type { ProjectNotFound } from "@louver/contracts/project";
import type {
  AuthenticatedKeySchema,
  SdkKeyRefSchema,
  SdkKeySchema,
} from "@louver/contracts/sdk-key";
import { SdkKeyNotFound } from "@louver/contracts/sdk-key";
import type { SdkSecret } from "@louver/contracts/sdk-secret";
import { SdkKeyRejected, SdkSecretSchema } from "@louver/contracts/sdk-secret";
import { ChangeSignal } from "@louver/db/change-signal";
import { Database } from "@louver/db/database";
import { and, eq, getColumns } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Base64Url from "effect/encoding/Base64Url";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Stream from "effect/Stream";
import * as Struct from "effect/Struct";

import { Audit, events } from "../audit/audit.ts";
import { requireVisible } from "../project/access.ts";
import { ProjectRows } from "../project/rows.ts";
import { watchEnvironments } from "../ruleset/watch-environments.ts";

type EnvironmentMissing = EnvironmentNotFound | ProjectNotFound;

export class SdkKeys extends Context.Service<
  SdkKeys,
  {
    readonly list: (
      environment: typeof EnvironmentRefSchema.Type
    ) => Effect.Effect<
      readonly (typeof SdkKeySchema.Type)[],
      EnvironmentMissing
    >;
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
      const { digestHex } = yield* Digest.Digest;
      const { randomBytes, uuidV7 } = yield* SecureRandom.SecureRandom;
      const { writeProject } = yield* ProjectRows;
      const { environments, sdkKeys } = db.tables;

      const columns = Struct.omit(getColumns(sdkKeys), ["secretHash"]);

      const hash = (secret: SdkSecret) =>
        digestHex(
          Digest.sha256,
          new TextEncoder().encode(Redacted.value(secret))
        );

      const find = Effect.fnUntraced(function* ({
        environmentId,
        projectId,
      }: typeof EnvironmentRefSchema.Type) {
        const rows = yield* db
          .select({ key: columns })
          .from(environments)
          .leftJoin(sdkKeys, eq(sdkKeys.environmentId, environments.id))
          .where(
            and(
              eq(environments.id, environmentId),
              eq(environments.projectId, projectId)
            )
          )
          .orderBy(sdkKeys.id);

        return rows.length === 0
          ? yield* new EnvironmentNotFound({ environmentId })
          : rows.flatMap(({ key }) => key ?? []);
      });

      const deleteKey = Effect.fnUntraced(function* ({
        environmentId,
        sdkKeyId,
      }: typeof SdkKeyRefSchema.Type) {
        const deleted = yield* db
          .delete(sdkKeys)
          .where(
            and(
              eq(sdkKeys.id, sdkKeyId),
              eq(sdkKeys.environmentId, environmentId)
            )
          )
          .returning({ id: sdkKeys.id });

        return yield* deleted.length === 0
          ? new SdkKeyNotFound({ sdkKeyId })
          : Effect.void;
      });

      const isDeleted = (id: (typeof AuthenticatedKeySchema.Type)["id"]) =>
        db
          .select({ id: sdkKeys.id })
          .from(sdkKeys)
          .where(eq(sdkKeys.id, id))
          .pipe(
            Effect.map((rows) => rows.length === 0),
            Effect.orElseSucceed(() => false)
          );

      const existingKeys = yield* watchEnvironments({
        isSame: () => false,
        read: (environmentId) =>
          Effect.map(
            db
              .select({ id: sdkKeys.id })
              .from(sdkKeys)
              .where(eq(sdkKeys.environmentId, environmentId)),
            (rows) => new Set(rows.map(({ id }) => id))
          ),
      });

      return SdkKeys.of({
        list: Effect.fn("SdkKeys.list")(
          (environment) =>
            Effect.andThen(
              requireVisible(environment.projectId),
              find(environment)
            ),
          Effect.catchTag("EffectDrizzleQueryError", Effect.die)
        ),

        create: Effect.fn("SdkKeys.create")(function* ({
          kind,
          name,
          ...environment
        }) {
          const random = Base64Url.encode(yield* randomBytes(32));

          const secret = SdkSecretSchema.make(
            Redacted.make(`louver_${kind}_${random}`)
          );

          const secretHash = yield* hash(secret);

          return yield* writeProject(environment.projectId, "admin", () =>
            Effect.gen(function* () {
              yield* find(environment);

              const key = {
                createdAt: yield* DateTime.nowAsDate,
                environmentId: environment.environmentId,
                id: SdkKeyIdSchema.make(yield* uuidV7()),
                lastCharacters: random.slice(-4),
                kind,
                name,
              };

              yield* db.insert(sdkKeys).values({ ...key, secretHash });
              yield* audit.record(
                events["sdkKey.created"].make({
                  ...environment,
                  sdkKeyId: key.id,
                })
              );

              return { key, secret };
            })
          );
        }),

        delete: Effect.fn("SdkKeys.delete")((ref) =>
          writeProject(ref.projectId, "admin", () =>
            find(ref).pipe(
              Effect.andThen(deleteKey(ref)),
              Effect.andThen(signal.announce([ref.environmentId])),
              Effect.andThen(audit.record(events["sdkKey.deleted"].make(ref)))
            )
          )
        ),

        authenticate: Effect.fn("SdkKeys.authenticate")(function* (secret) {
          const [key] = yield* db
            .select({
              environmentId: sdkKeys.environmentId,
              id: sdkKeys.id,
              kind: sdkKeys.kind,
            })
            .from(sdkKeys)
            .where(eq(sdkKeys.secretHash, yield* hash(secret)))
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
      SecureRandom.layerWebCrypto,
      Digest.layerWebCrypto,
    ])
  );
}
