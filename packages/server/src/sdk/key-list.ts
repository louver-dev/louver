import { SameSchema } from "@louver/contracts/list/answer";
import { SdkKeysPageSchema } from "@louver/contracts/list/sdk-keys/answer";
import type { SdkKeysQuestionSchema } from "@louver/contracts/list/sdk-keys/answer";
import { sdkKeysPageOf } from "@louver/contracts/list/sdk-keys/page";
import { EnvironmentNotFound } from "@louver/contracts/project/environment";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { Database } from "@louver/db/database";
import { and, eq, getColumns } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { requireVisible } from "#server/project/access.ts";
import { digestMaker } from "#server/watch/digest.ts";

const ShownSchema = Schema.Struct(
  Struct.omit(SdkKeysPageSchema.fields, ["_tag", "digest"])
);

/** Searches in the SDK keys of an environment. */
export class SdkKeyList extends Context.Service<
  SdkKeyList,
  {
    /** The first `rows` of the keys that fit the search, the oldest first. In a search, the best matches come before the others. Pass the digest of the page that you have as `known`, and you get `Same` if it is still right. */
    readonly page: (
      question: typeof SdkKeysQuestionSchema.Type & {
        readonly known?: string;
        readonly rows: number;
      }
    ) => Effect.Effect<
      typeof SameSchema.Type | typeof SdkKeysPageSchema.Type,
      EnvironmentNotFound | ProjectNotFound
    >;
  }
>()("@louver/server/sdk/key-list/SdkKeyList") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const makeDigest = yield* digestMaker;
      const digestOf = makeDigest(ShownSchema);
      const { environments, sdkKeys } = db.tables;
      const columns = Struct.omit(getColumns(sdkKeys), ["secretHash"]);

      return SdkKeyList.of({
        page: Effect.fn("SdkKeyList.page")(function* ({
          environmentId,
          known,
          projectId,
          ...search
        }) {
          yield* requireVisible(projectId);

          const found = yield* db
            .select({ key: columns })
            .from(environments)
            .leftJoin(sdkKeys, eq(sdkKeys.environmentId, environments.id))
            .where(
              and(
                eq(environments.id, environmentId),
                eq(environments.projectId, projectId)
              )
            )
            .orderBy(sdkKeys.id)
            .pipe(Effect.orDie);

          if (found.length === 0) {
            return yield* new EnvironmentNotFound({ environmentId });
          }

          const keys = Arr.flatMapNullishOr(found, ({ key }) => key);
          const shown = sdkKeysPageOf(keys, search);
          const digest = yield* digestOf(shown);

          return digest === known
            ? SameSchema.make({})
            : SdkKeysPageSchema.make({ ...shown, digest });
        }),
      });
    })
  ).pipe(Layer.provide(Digest.layerWebCrypto));
}
