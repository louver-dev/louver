import { layer as database, layerFromFile } from "@louver/db/node";

import { clientLayer, fileLayer } from "#effect/app.ts";

/**
 * Runs Louver in your app and stores the flags in a SQLite file. If the file does not exist, Louver creates it.
 *
 * @returns A layer that provides `Flags` and `Management`.
 * @stability unstable
 */
export const layer = fileLayer(layerFromFile);

/**
 * Runs Louver in your app and stores the flags with the SQLite client that your app already has.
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
