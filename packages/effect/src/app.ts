import type { ChangeSignal } from "@louver/db/change-signal";
import type { LouverDatabase } from "@louver/db/louver-database";
import { databaseAudit } from "@louver/server/audit";
import { Environments } from "@louver/server/environments";
import { Projects } from "@louver/server/projects";
import { Rulesets } from "@louver/server/rulesets";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";

import { Flags } from "#effect/flag/flags.ts";
import type { WaitOptions } from "#effect/flag/reader.ts";
import { flagsFrom } from "#effect/flag/reader.ts";
import type { EnvironmentKeys } from "#effect/project/environment-by-key.ts";
import {
  environmentByKeyIn,
  withDefaults,
} from "#effect/project/environment-by-key.ts";

import { Management } from "./management.ts";

/** The settings of Louver in your app. All of them are optional. */
export interface AppOptions extends Partial<EnvironmentKeys>, WaitOptions {
  /** Records who changed what in the table `louver_audit_log`. Defaults to `false`. */
  readonly audit?: boolean;
}

/** The settings of Louver in an app that stores the flags in a SQLite file. */
export interface FileOptions extends AppOptions {
  /** The path of the file, for example `louver.db`. */
  readonly file: string;
}

const withAudit = <A, E, R>(
  layer: Layer.Layer<A, E, R>,
  { audit = false }: AppOptions
) => (audit ? Layer.provide(layer, databaseAudit) : layer);

const flagsLayer = (options: AppOptions) =>
  Layer.effect(
    Flags,
    Effect.gen(function* () {
      const environmentByKey = environmentByKeyIn({
        environments: yield* Environments,
        projects: yield* Projects,
      });

      const { environmentId } = yield* environmentByKey(
        withDefaults(options)
      ).pipe(Effect.orDie);

      const rulesets = yield* Rulesets;

      return yield* flagsFrom(
        rulesets.changes(environmentId).pipe(
          Stream.tapError(() =>
            Effect.logWarning(
              "The environment does not exist. The flags keep their values. To create the environment again, restart the app"
            )
          ),
          Stream.retry(Schedule.spaced("5 seconds")),
          Stream.orDie
        ),
        options
      );
    })
  ).pipe(
    Layer.provide([
      withAudit(Layer.merge(Environments.layer, Projects.layer), options),
      Rulesets.layer,
    ])
  );

/**
 * Runs Louver in an app that has the database. Two apps in one process share nothing, and an app that a program provides twice still starts once.
 *
 * @param database - Where Louver stores its flags, such as `Postgres.layer`.
 * @param options - The settings of the app.
 * @returns A layer that provides `Flags` and `Management`.
 */
export const appLayer = <E, R>(
  database: Layer.Layer<ChangeSignal | LouverDatabase, E, R>,
  options: AppOptions = {}
) =>
  flagsLayer(options).pipe(
    Layer.provideMerge(withAudit(Management.layer(options), options)),
    Layer.provideMerge(database),
    Layer.fresh,
    Layer.build,
    Layer.effectContext
  );

/**
 * Runs Louver in an app that already has a client for the database.
 *
 * @param database - The layer of the database. It needs the client.
 * @returns A function that takes the settings of the app.
 */
export const clientLayer =
  <E, R>(database: Layer.Layer<ChangeSignal | LouverDatabase, E, R>) =>
  (options?: AppOptions) =>
    appLayer(database, options);

/**
 * Runs Louver in an app that stores the flags in a SQLite file.
 *
 * @param open - Opens the file.
 * @returns A function that takes the settings of the app.
 */
export const fileLayer =
  <E, R>(
    open: (file: string) => Layer.Layer<ChangeSignal | LouverDatabase, E, R>
  ) =>
  ({ file, ...options }: FileOptions) =>
    appLayer(open(file), options);
