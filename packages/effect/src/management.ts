import { Access } from "@louver/server/access";
import { Actor } from "@louver/server/actor";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Projects } from "@louver/server/projects";
import { SdkKeys } from "@louver/server/sdk-keys";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { createBooleanFlagIn } from "./flag/boolean-flag.ts";
import { environmentByKeyIn } from "./project/environment-by-key.ts";

/** The id of the user who makes a change. It appears in the audit log and in the history of a flag. */
export { Actor } from "@louver/server/actor";

/** The role of the user in each project. `Management` checks it on each call. By default, `Management` allows every call. */
export { Access } from "@louver/server/access";

/**
 * Runs an effect with the id and the roles of a user. It provides `Actor` and `Access`.
 *
 * @returns A function that you add to the `pipe` of the effect.
 */
export const actAs = ({
  id,
  roles,
}: (typeof Access)["Service"] & { readonly id: string }) =>
  Effect.provideContext(
    Context.make(Actor, id).pipe(Context.add(Access, { roles }))
  );

/** Records each change in the database. Provide it to `Management.layer`. */
export { databaseAudit as auditLayer } from "@louver/server/audit";

/** Changes projects, environments, flags, and SDK keys. By default, it allows every call. To check roles, provide `Access`. */
export class Management extends Context.Service<
  Management,
  {
    /** Creates a flag with the values `true` and `false`. The flag is off in all environments. If the key or the name is not valid, the call fails with a `SchemaError`. */
    readonly createBooleanFlag: ReturnType<typeof createBooleanFlagIn>;
    /** Returns the ids of an environment and its project. If one of them does not exist, the call creates it. */
    readonly environmentByKey: ReturnType<typeof environmentByKeyIn>;
    readonly environments: Environments["Service"];
    readonly flags: Flags["Service"];
    readonly projects: Projects["Service"];
    readonly sdkKeys: SdkKeys["Service"];
  }
>()("@louver/effect/management") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const environments = yield* Environments;
      const flags = yield* Flags;
      const projects = yield* Projects;
      const sdkKeys = yield* SdkKeys;

      return {
        createBooleanFlag: createBooleanFlagIn(flags),
        environmentByKey: environmentByKeyIn({ environments, projects }),
        environments,
        flags,
        projects,
        sdkKeys,
      };
    })
  ).pipe(
    Layer.provide([
      Environments.layer,
      Flags.layer,
      Projects.layer,
      SdkKeys.layer,
    ])
  );
}
