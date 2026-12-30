import * as SqliteClient from "@effect/sql-sqlite-do/SqliteClient";
import { layer as database } from "@louver/db/durable-object";
import * as Layer from "effect/Layer";

import type { AppOptions } from "#effect/app.ts";
import { appLayer, clientLayer } from "#effect/app.ts";

/**
 * Runs Louver in a Durable Object and stores the flags in its SQLite database.
 *
 * @returns A layer that provides `Flags` and `Management`.
 * @stability unstable
 */
export const layer = ({
  storage,
  ...options
}: AppOptions & {
  /** The `storage` of the state that Cloudflare passes to the constructor. */
  readonly storage: NonNullable<SqliteClient.SqliteClientConfig["storage"]>;
}) =>
  appLayer(Layer.provide(database, SqliteClient.layer({ storage })), options);

/**
 * Runs Louver in a Durable Object and stores the flags with the SQLite client that your app already has.
 *
 * @param options - The settings of Louver in your app.
 * @returns A layer that provides `Flags` and `Management`.
 * @stability unstable
 */
export const layerFromClient = clientLayer(database);

/** @stability unstable */
export { routes } from "#effect/routes.ts";

export type { ChangeSignal } from "@louver/db/change-signal";

export type { LouverDatabase } from "@louver/db/louver-database";
