import {
  EnvironmentIdSchema,
  FlagIdSchema,
  ProjectIdSchema,
} from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { eq } from "drizzle-orm";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { Database } from "#db/database.ts";

export const config = {
  fallthrough: { type: "variant", variant: "on" },
  offVariant: "off",
  on: true,
  rules: [],
  targets: [],
} satisfies FlagConfig;

export const production = {
  key: EntityKeySchema.make("production"),
  name: NameSchema.make("Production"),
};

export const newId = Effect.sync(() => SecureRandom.uuidV7Unsafe());

export const createFlag = Effect.gen(function* () {
  const db = yield* Database;
  const createdAt = yield* DateTime.nowAsDate;
  const project = yield* Effect.map(newId, (id) => ProjectIdSchema.make(id));

  const environment = yield* Effect.map(newId, (id) =>
    EnvironmentIdSchema.make(id)
  );

  const flag = yield* Effect.map(newId, (id) => FlagIdSchema.make(id));

  yield* db.insert(db.tables.projects).values({
    id: project,
    key: EntityKeySchema.make(project),
    name: NameSchema.make("Shop"),
    createdAt,
  });

  yield* db.insert(db.tables.environments).values({
    id: environment,
    ...production,
    projectId: project,
    version: 1,
    createdAt,
  });

  yield* db.insert(db.tables.flags).values({
    clientSide: true,
    description: DescriptionSchema.make(""),
    id: flag,
    key: EntityKeySchema.make("checkout"),
    name: NameSchema.make("Checkout"),
    projectId: project,
    defaultVariants: { off: "off", on: "on" },
    revision: 1,
    salt: flag,
    tags: [],
    variants: [
      { id: "on", value: true },
      { id: "off", value: false },
    ],
    createdAt,
  });

  yield* db.insert(db.tables.flagRevisions).values({
    environmentId: environment,
    flagId: flag,
    revision: 1,
    config,
    createdAt,
  });

  yield* db.insert(db.tables.flagConfigs).values({
    environmentId: environment,
    flagId: flag,
    revision: 1,
  });

  return { environment, flag, project };
});

export type Flag = Effect.Success<typeof createFlag>;

export const readVersion = Effect.fnUntraced(function* ({ environment }: Flag) {
  const db = yield* Database;

  const [row] = yield* db
    .select({ version: db.tables.environments.version })
    .from(db.tables.environments)
    .where(eq(db.tables.environments.id, environment));

  return row?.version;
});

export const bumpVersion = Effect.fnUntraced(function* (
  { environment }: Flag,
  version: number
) {
  const db = yield* Database;

  yield* db
    .update(db.tables.environments)
    .set({ version })
    .where(eq(db.tables.environments.id, environment));
});
