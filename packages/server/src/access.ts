import type { ProjectRole } from "@louver/contracts/access";
import { Forbidden, ProjectRoleSchema } from "@louver/contracts/access";
import type { ProjectId } from "@louver/contracts/id";
import { ProjectNotFound } from "@louver/contracts/project";
import { Context, Effect } from "effect";

export type ProjectRoles = ReadonlyMap<ProjectId, ProjectRole>;

/** What the caller may do. Without it, everything: the app itself is the caller. */
export const Access = Context.Reference<
  "everything" | { readonly roles: Effect.Effect<ProjectRoles> }
>("@louver/server/access", { defaultValue: () => "everything" });

const { literals: rolesByRank } = ProjectRoleSchema;

const roleIn = Effect.fnUntraced(function* (projectId: ProjectId) {
  const access = yield* Access;

  if (access === "everything") {
    return "admin";
  }

  const role = (yield* access.roles).get(projectId);

  return role ?? (yield* new ProjectNotFound({ projectId }));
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

export const requireOwner = Effect.flatMap(Access, (access) =>
  access === "everything" ? Effect.void : new Forbidden({ needs: "owner" })
);
