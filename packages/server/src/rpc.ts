import type { Unauthorized } from "@louver/contracts/unauthorized";
import type { UserId, UserSchema } from "@louver/contracts/user";
import { Authenticated } from "@louver/rpc/authenticated";
import { CurrentUser } from "@louver/rpc/current-user";
import { ManagementRpcs } from "@louver/rpc/management";
import { Context, Effect, Layer } from "effect";
import type { Headers } from "effect/http";

import { Access } from "#server/access.ts";
import { Actor } from "#server/actor.ts";
import { Environments } from "#server/environments.ts";
import { Flags } from "#server/flags.ts";
import { HoldUser, Members } from "#server/members.ts";
import { Projects } from "#server/projects.ts";
import { SdkKeys } from "#server/sdk/keys.ts";

/** The users of Louver itself. */
export interface KnownUsers {
  readonly authenticate: (
    headers: Headers.Headers
  ) => Effect.Effect<typeof UserSchema.Type, Unauthorized>;
  readonly hold: (typeof HoldUser)["Service"];
  /** Louver asks again in each write, so that somebody who just lost the role cannot use it. */
  readonly isOwner: (userId: UserId) => Effect.Effect<boolean>;
}

/** Runs each call as the user of its request. An owner may do everything, everybody else what the roles in the projects allow. */
export const authenticatedBy = <E, R>(
  knownUsers: Effect.Effect<KnownUsers, E, R>
) =>
  Layer.effect(
    Authenticated,
    Effect.gen(function* () {
      const { authenticate, hold, isOwner } = yield* knownUsers;
      const { rolesOf: memberRoles } = yield* Members;

      const rolesOf = Effect.fnUntraced(function* (userId: UserId) {
        return (yield* isOwner(userId))
          ? "everything"
          : yield* memberRoles(userId);
      });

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
