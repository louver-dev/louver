import type { ProjectRole } from "@louver/contracts/access";
import { Forbidden, ProjectRoleSchema } from "@louver/contracts/access";
import type { ProjectId } from "@louver/contracts/id";
import { ProjectNotFound } from "@louver/contracts/project";
import { Context, Effect } from "effect";

export type ProjectRoles = ReadonlyMap<ProjectId, ProjectRole>;

/** What the caller may do. Without it, everything: the app itself is the caller. Each write asks for `roles` in its transaction, so a role that somebody just lost no longer counts. */
export const Access = Context.Reference<{
  readonly roles: Effect.Effect<"everything" | ProjectRoles>;
}>("@louver/server/access", {
  defaultValue: () => ({ roles: Effect.succeed("everything") }),
});

export const currentRoles = Effect.flatMap(Access, ({ roles }) => roles);

const { literals: rolesByRank } = ProjectRoleSchema;

const roleIn = Effect.fnUntraced(function* (projectId: ProjectId) {
  const roles = yield* currentRoles;

  if (roles === "everything") {
    return "admin";
  }

  return roles.get(projectId) ?? (yield* new ProjectNotFound({ projectId }));
});

/** A project without a role for the caller looks like one that does not exist. */
export const requireVisible = (projectId: ProjectId) =>
  Effect.asVoid(roleIn(projectId));

export const requireRole = Effect.fnUntraced(function* (
  projectId: ProjectId,
  needs: ProjectRole
) {
  const role = yield* roleIn(projectId);

  return yield* rolesByRank.indexOf(role) < rolesByRank.indexOf(needs)
    ? new Forbidden({ needs })
    : Effect.void;
});

export const requireOwner = Effect.flatMap(currentRoles, (roles) =>
  roles === "everything" ? Effect.void : new Forbidden({ needs: "owner" })
);
