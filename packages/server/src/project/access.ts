import type { ProjectId } from "@louver/contracts/id";
import type { ProjectRole } from "@louver/contracts/project/access";
import { Forbidden, ProjectRoleSchema } from "@louver/contracts/project/access";
import { ProjectNotFound } from "@louver/contracts/project/project";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";

export type ProjectRoles = ReadonlyMap<ProjectId, ProjectRole>;

/** The role of the caller in each project. By default, the caller can do everything. Louver runs `roles` again for each check, so it must return the current roles. */
export const Access = Context.Reference<{
  readonly roles: Effect.Effect<"everything" | ProjectRoles>;
}>("@louver/server/project/access", {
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

/** Fails with `ProjectNotFound` if the caller has no role in the project. */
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
