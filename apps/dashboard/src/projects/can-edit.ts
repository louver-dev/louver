import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { RoleOfUserSchema } from "@louver/contracts/project/member";
import type { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

/** The role of a person in a project as the query has it. */
export type OwnRole = AsyncResult.AsyncResult<
  typeof RoleOfUserSchema.Type,
  unknown
>;

/** What `rightsIn` can answer. */
export const RightsSchema = Schema.Literals([
  "adminsOnly",
  "edit",
  "read",
  "unknown",
]);

/**
 * What a person may do with the flags of an environment: change them, only read them because of
 * their `role`, or only read them because the environment is for admins. It is `unknown` until the
 * role is there. A person without one can only read. A role that is there still counts when a later
 * request fails. If there is none after a failure the answer is `edit`, because then the server decides.
 */
export const rightsIn = (
  { adminsOnly }: Pick<typeof EnvironmentSchema.Type, "adminsOnly">,
  user: typeof UserSchema.Type,
  role: OwnRole
) => {
  if (user.owner) {
    return "edit";
  }

  return role.pipe(
    AsyncResult.value,
    Option.match({
      onNone: () => (AsyncResult.isFailure(role) ? "edit" : "unknown"),
      onSome: ({ role: known = "viewer" }) => {
        if (known === "viewer") {
          return "read";
        }

        return adminsOnly && known === "editor" ? "adminsOnly" : "edit";
      },
    })
  );
};

/**
 * Tells if a person may change flags and segments. While their `role` is unknown the answer is no,
 * and yes if it cannot be read, because then the server decides.
 */
export const canEdit = (user: typeof UserSchema.Type, role: OwnRole) =>
  rightsIn({ adminsOnly: false }, user, role) === "edit";

/**
 * Tells if a person may delete a flag or a segment. It goes away in every environment, so they need
 * the right to change all of them.
 */
export const canDelete = (
  environments: readonly Pick<typeof EnvironmentSchema.Type, "adminsOnly">[],
  user: typeof UserSchema.Type,
  role: OwnRole
) =>
  Arr.every(
    environments,
    (environment) => rightsIn(environment, user, role) === "edit"
  );
