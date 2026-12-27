import {
  EnvironmentIdSchema,
  FlagIdSchema,
  ProjectIdSchema,
} from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { and, eq } from "drizzle-orm";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { Database } from "../../src/database.ts";

class RevisionConflict extends Schema.TaggedError<
  RevisionConflict,
  { readonly brand: unique symbol }
>()("RevisionConflict", {}) {}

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
  const { insert, tables } = yield* Database;
  const createdAt = yield* DateTime.nowAsDate;
  const project = yield* Effect.map(newId, (id) => ProjectIdSchema.make(id));

  const environment = yield* Effect.map(newId, (id) =>
    EnvironmentIdSchema.make(id)
  );

  const flag = yield* Effect.map(newId, (id) => FlagIdSchema.make(id));

  yield* insert(tables.projects).values({
    id: project,
    key: EntityKeySchema.make(project),
    name: NameSchema.make("Shop"),
    createdAt,
  });

  yield* insert(tables.environments).values({
    id: environment,
    ...production,
    projectId: project,
    version: 1,
    createdAt,
  });

  yield* insert(tables.flags).values({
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

  yield* insert(tables.flagRevisions).values({
    environmentId: environment,
    flagId: flag,
    revision: 1,
    config,
    createdAt,
  });

  yield* insert(tables.flagConfigs).values({
    environmentId: environment,
    flagId: flag,
    revision: 1,
  });

  return { environment, flag, project };
});

export type Flag = Effect.Success<typeof createFlag>;

export const readVersion = Effect.fnUntraced(function* ({ environment }: Flag) {
  const { select, tables } = yield* Database;

  const [row] = yield* select({ version: tables.environments.version })
    .from(tables.environments)
    .where(eq(tables.environments.id, environment));

  return row?.version;
});

export const bumpVersion = Effect.fnUntraced(function* (
  { environment }: Flag,
  version: number
) {
  const { tables, update } = yield* Database;

  yield* update(tables.environments)
    .set({ version })
    .where(eq(tables.environments.id, environment));
});

export const saveConfig = Effect.fnUntraced(function* (
  { environment, flag }: Flag,
  expected: number
) {
  const { insert, select, tables, update } = yield* Database;
  const { environments, flagConfigs, flagRevisions } = tables;
  const createdAt = yield* DateTime.nowAsDate;
  const revision = expected + 1;

  const isCurrent = and(
    eq(flagConfigs.flagId, flag),
    eq(flagConfigs.environmentId, environment)
  );

  yield* update(environments)
    .set({ version: revision })
    .where(eq(environments.id, environment));

  const [current] = yield* select().from(flagConfigs).where(isCurrent);

  if (current?.revision !== expected) {
    return yield* new RevisionConflict();
  }

  yield* insert(flagRevisions).values({
    config: { ...config, on: false },
    environmentId: environment,
    flagId: flag,
    createdAt,
    revision,
  });

  yield* update(flagConfigs).set({ revision }).where(isCurrent);

  return revision;
});
