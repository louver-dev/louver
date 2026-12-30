import type { FlagDetailsSchema } from "@louver/contracts/flag/flag";
import type { ProjectId } from "@louver/contracts/id";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import type { UserId } from "@louver/contracts/user/user";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";

import type { ProjectRoles } from "#server/project/access.ts";

/** The role of any user in each project. By default, every id can do everything, because apps can have their own users. */
export const RolesOf = Context.Reference<
  (userId: UserId) => Effect.Effect<"everything" | ProjectRoles>
>("@louver/server/flag/maintainer/RolesOf", {
  defaultValue: () => () => Effect.succeed("everything"),
});

/** Fails if the maintainer of a flag cannot see its project. */
export const requireMaintainer = Effect.fnUntraced(function* (
  projectId: ProjectId,
  { maintainerId }: Pick<typeof FlagDetailsSchema.Type, "maintainerId">
) {
  const rolesOf = yield* RolesOf;

  const roles =
    maintainerId === null ? "everything" : yield* rolesOf(maintainerId);

  return yield* roles === "everything" || roles.has(projectId)
    ? Effect.void
    : new InvalidFlag({
        issues: [
          {
            message: "No user with this id has a role in the project",
            path: ["maintainerId"],
          },
        ],
      });
});
