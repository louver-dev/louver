import { layer as database, layerFromUrl } from "@louver/db/postgres";
import type * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Redacted from "effect/Redacted";

import type { AppOptions } from "./app.ts";
import { appLayer, clientLayer } from "./app.ts";

/**
 * Runs Louver in your app and stores the flags in Postgres.
 *
 * @returns A layer that provides `Flags` and `Management`.
 * @stability unstable
 */
export const layer = ({
  url,
  ...options
}: AppOptions & {
  /** The address of the database, for example `Config.Redacted("DATABASE_URL")`. */
  readonly url: Config.Config<Redacted.Redacted>;
}) => appLayer(url.pipe(Effect.map(layerFromUrl), Layer.unwrap), options);

/**
 * Runs Louver in your app and stores the flags with the Postgres client that your app already has.
 *
 * @param options - The settings of Louver in your app.
 * @returns A layer that provides `Flags` and `Management`.
 * @stability unstable
 */
export const layerFromClient = clientLayer(database);

/** @stability unstable */
export { routes } from "./routes.ts";

export type { ChangeSignal } from "@louver/db/change-signal";

export type { LouverDatabase } from "@louver/db/louver-database";
