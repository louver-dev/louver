import type { FlagConfig } from "@louver/core/flag";
import { and, eq } from "drizzle-orm";
import { DateTime, Effect, Schema } from "effect";
import { uuidV7Unsafe } from "effect/crypto/SecureRandom";

import { Database } from "#db/database.ts";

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

export const newId = Effect.sync(() => uuidV7Unsafe());

export const createFlag = Effect.gen(function* () {
  const { insert, tables } = yield* Database;
  const createdAt = yield* DateTime.nowAsDate;
  const project = yield* newId;
  const environment = yield* newId;
  const flag = yield* newId;

  yield* insert(tables.projects).values({
    id: project,
    key: project,
    name: "Shop",
    createdAt,
  });
  yield* insert(tables.environments).values({
    id: environment,
    key: "production",
    name: "Production",
    projectId: project,
    version: 1,
    createdAt,
  });
  yield* insert(tables.flags).values({
    clientSide: true,
    description: "",
    id: flag,
    key: "checkout",
    name: "Checkout",
    projectId: project,
    salt: flag,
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
