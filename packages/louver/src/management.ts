import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Projects } from "@louver/server/projects";
import { SdkKeys } from "@louver/server/sdk-keys";
import { Context, Effect, Layer } from "effect";

export { EntityKeySchema as Key } from "@louver/contracts/key";

export {
  DescriptionSchema as Description,
  NameSchema as Name,
} from "@louver/contracts/text";

/** Who makes a change, for the audit log and the history of a flag. */
export { Actor } from "@louver/server/actor";

/** Provide it to `Management.layer` to record every change in the database. */
export { databaseAudit as auditLayer } from "@louver/server/audit";

/** Changes projects, environments, flags and SDK keys. It checks no permissions, so the app decides who may call it. */
export class Management extends Context.Service<
  Management,
  {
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
