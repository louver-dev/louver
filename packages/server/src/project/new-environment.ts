import { EnvironmentIdSchema } from "@louver/contracts/id";
import { KeyTaken } from "@louver/contracts/key";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import { Database } from "@louver/db/database";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { Audit, events } from "#server/audit/audit.ts";

/** Adds an environment to a project. Run it in a transaction, after you checked the role of the caller. */
export const environmentAdder = Effect.gen(function* () {
  const { expectUnique, insert, tables } = yield* Database;
  const audit = yield* Audit;
  const { uuidV7 } = yield* SecureRandom.SecureRandom;

  return Effect.fnUntraced(function* ({
    key,
    name,
    projectId,
  }: Pick<typeof EnvironmentSchema.Type, "key" | "name" | "projectId">) {
    const uuid = yield* uuidV7();

    const environment = {
      adminsOnly: false,
      createdAt: yield* DateTime.nowAsDate,
      id: EnvironmentIdSchema.make(uuid),
      version: 1,
      key,
      name,
      projectId,
    };

    yield* insert(tables.environments)
      .values({ ...environment, versionId: uuid })
      .pipe(
        expectUnique,
        Effect.catchTag("UniqueViolation", () => new KeyTaken())
      );

    yield* audit.record(
      events["environment.created"].make({
        environmentId: environment.id,
        key,
        projectId,
      })
    );

    return environment;
  });
});
