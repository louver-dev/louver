import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Projects } from "@louver/server/projects";
import { SdkKeys } from "@louver/server/sdk-keys";
import { Context, Effect, Layer } from "effect";

import { makeCreateBooleanFlag } from "#louver/boolean-flag.ts";
import { makeEnvironmentByKey } from "#louver/environment-by-key.ts";

/** Who makes a change, for the audit log and the history of a flag. */
export { Actor } from "@louver/server/actor";

/** What the caller may do, for apps with roles. Give the role of the caller in each project, and `Management` checks it. Without it, the caller may do everything. */
export { Access } from "@louver/server/access";

/** Provide it to `Management.layer` to record every change in the database. */
export { databaseAudit as auditLayer } from "@louver/server/audit";

/** Changes projects, environments, flags and SDK keys. Without `Access` it allows everything, so the app decides who may call it. */
export class Management extends Context.Service<
  Management,
  {
    /** Creates a flag that is on or off. It is off in every environment, and serves `true` once it is turned on. A key or name that is not valid fails with a `SchemaError`. */
    readonly createBooleanFlag: Effect.Success<typeof makeCreateBooleanFlag>;
    /** Finds an environment, or creates it and its project. Its ids are what the other services ask for. */
    readonly environmentByKey: Effect.Success<typeof makeEnvironmentByKey>;
    readonly environments: Environments["Service"];
    readonly flags: Flags["Service"];
    readonly projects: Projects["Service"];
    readonly sdkKeys: SdkKeys["Service"];
  }
>()("louver/management") {
  static readonly layer = Layer.effect(
    this,
    Effect.all(
      {
        createBooleanFlag: makeCreateBooleanFlag,
        environmentByKey: makeEnvironmentByKey,
        environments: Environments,
        flags: Flags,
        projects: Projects,
        sdkKeys: SdkKeys,
      },
      { concurrency: 1 }
    )
  ).pipe(
    Layer.provide([
      Environments.layer,
      Flags.layer,
      Projects.layer,
      SdkKeys.layer,
    ])
  );
}
