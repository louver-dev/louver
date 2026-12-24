import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import type { UserId, UserSchema } from "@louver/contracts/user/user";
import { Authenticated } from "@louver/rpc/authenticated";
import { CurrentUser } from "@louver/rpc/current-user";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import type * as Headers from "effect/http/Headers";
import * as Layer from "effect/Layer";

import { Actor } from "./audit/actor.ts";
import { Flags } from "./flag/flags.ts";
import type { ProjectRoles } from "./project/access.ts";
import { Access } from "./project/access.ts";
import { Environments } from "./project/environments.ts";
import { HoldUser, Members } from "./project/members.ts";
import { Projects } from "./project/projects.ts";
import { SdkKeys } from "./sdk/keys.ts";

/** Finds the users that sign in to Louver. */
export interface KnownUsers {
  readonly authenticate: (
    headers: Headers.Headers
  ) => Effect.Effect<typeof UserSchema.Type, Unauthorized>;
  readonly hold: (typeof HoldUser)["Service"];
  /** Returns `everything` for an owner. Louver runs it again for each check, so it must return the current roles. */
  readonly rolesOf: (
    userId: UserId
  ) => Effect.Effect<"everything" | ProjectRoles>;
}

/** Runs each call as the signed-in user. An owner can do everything. All other users need a role in the project. */
export const authenticatedBy = <E, R>(
  knownUsers: Effect.Effect<KnownUsers, E, R>
) =>
  Layer.effect(
    Authenticated,
    Effect.gen(function* () {
      const { authenticate, hold, rolesOf } = yield* knownUsers;

      return (handler, { headers }) =>
        Effect.flatMap(authenticate(headers), (user) =>
          Effect.provideContext(
            handler,
            Context.make(CurrentUser, user).pipe(
              Context.add(Actor, user.id),
              Context.add(Access, { roles: rolesOf(user.id) }),
              Context.add(HoldUser, hold)
            )
          )
        );
    })
  );

export const ManagementHandlers = ManagementRpcs.toLayer(
  Effect.gen(function* () {
    const environments = yield* Environments;
    const flags = yield* Flags;
    const members = yield* Members;
    const projects = yield* Projects;
    const sdkKeys = yield* SdkKeys;

    return ManagementRpcs.of({
      "environments.create": environments.create,
      "environments.delete": environments.delete,
      "environments.list": ({ projectId }) => environments.list(projectId),
      "environments.rename": environments.rename,
      "environments.setAdminsOnly": environments.setAdminsOnly,
      "flags.create": flags.create,
      "flags.delete": flags.delete,
      "flags.get": flags.get,
      "flags.getConfig": flags.getConfig,
      "flags.history": flags.history,
      "flags.list": ({ projectId }) => flags.list(projectId),
      "flags.saveConfig": flags.saveConfig,
      "flags.update": flags.update,
      "members.list": ({ projectId }) => members.list(projectId),
      "members.remove": members.remove,
      "members.set": members.set,
      "projects.create": projects.create,
      "projects.delete": ({ projectId }) => projects.delete(projectId),
      "projects.list": () => projects.list,
      "projects.rename": projects.rename,
      "sdkKeys.create": sdkKeys.create,
      "sdkKeys.delete": sdkKeys.delete,
      "sdkKeys.list": sdkKeys.list,
    });
  })
).pipe(
  Layer.provide([
    Environments.layer,
    Flags.layer,
    Members.layer,
    Projects.layer,
    SdkKeys.layer,
  ])
);
