import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { MemberSchema } from "@louver/contracts/project/member";
import type { OtherUserSchema } from "@louver/contracts/user/listed-user";
import type { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

/** The members of a project as the query has them. */
export type Members = AsyncResult.AsyncResult<
  readonly (typeof MemberSchema.Type)[],
  unknown
>;

/**
 * Tells if a person may change flags and segments. While the members are unknown the answer is no,
 * and yes if they cannot be read, because then the server decides.
 */
export const canEdit = (user: typeof UserSchema.Type, members: Members) =>
  user.owner ||
  AsyncResult.match(members, {
    onFailure: () => true,
    onInitial: () => false,
    onSuccess: ({ value }) =>
      Arr.some(
        value,
        ({ role, userId }) => userId === user.id && role !== "viewer"
      ),
  });

/**
 * The people who can see a project, so that a flag of it can be theirs: its members and the owners.
 * If the members cannot be read, it is everybody, because then the server decides.
 */
export const peopleIn = (
  people: readonly (typeof OtherUserSchema.Type)[],
  members: Members
) => {
  if (AsyncResult.isFailure(members)) {
    return people;
  }

  const known = members.pipe(
    AsyncResult.value,
    Option.getOrElse(() => [])
  );

  return Arr.filter(
    people,
    ({ id, owner }) => owner || Arr.some(known, ({ userId }) => userId === id)
  );
};

/** What `rightsIn` can answer. */
export const RightsSchema = Schema.Literals([
  "adminsOnly",
  "edit",
  "read",
  "unknown",
]);

/**
 * What a person may do with the flags of an environment: change them, only read them because of
 * their role, or only read them because the environment is for admins. It is `unknown` until the
 * members are there, and if they cannot be read the answer is `edit`, because then the server decides.
 */
export const rightsIn = (
  { adminsOnly }: Pick<typeof EnvironmentSchema.Type, "adminsOnly">,
  user: typeof UserSchema.Type,
  members: Members
) => {
  if (user.owner || AsyncResult.isFailure(members)) {
    return "edit";
  }

  return AsyncResult.value(members).pipe(
    Option.match({
      onNone: () => "unknown" as const,
      onSome: (known) => {
        const role = Arr.findFirst(
          known,
          ({ userId }) => userId === user.id
        ).pipe(
          Option.map((member) => member.role),
          Option.getOrElse(() => "viewer" as const)
        );

        if (role === "viewer") {
          return "read";
        }

        return adminsOnly && role === "editor" ? "adminsOnly" : "edit";
      },
    })
  );
};

/**
 * Tells if a person may delete a flag or a segment. It goes away in every environment, so they need
 * the right to change all of them.
 */
export const canDelete = (
  environments: readonly Pick<typeof EnvironmentSchema.Type, "adminsOnly">[],
  user: typeof UserSchema.Type,
  members: Members
) =>
  Arr.every(
    environments,
    (environment) => rightsIn(environment, user, members) === "edit"
  );
