import { MemberSchema } from "@louver/contracts/project/member";
import { OtherUserSchema } from "@louver/contracts/user/listed-user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

/**
 * Somebody who can open a project. An owner has no `role`, because they can do everything. The
 * `user` is missing if the account of a member does not exist any more.
 */
export const PersonSchema = Schema.Struct({
  id: OtherUserSchema.fields.id,
  role: Schema.Option(MemberSchema.fields.role),
  user: Schema.Option(OtherUserSchema),
});

/** Somebody who can open a project. */
export type Person = typeof PersonSchema.Type;

const ownersFirst = Order.combine(
  Order.mapInput(
    Order.flip(Order.Boolean),
    ({ owner }: typeof OtherUserSchema.Type) => owner
  ),
  Order.mapInput(Order.String, ({ name }: typeof OtherUserSchema.Type) =>
    Str.toLowerCase(name)
  )
);

/**
 * Everybody who can open a project: the owners, then its members, both by name. The `others` can
 * sign in but have no role in the project.
 */
export const sortPeople = (
  members: readonly (typeof MemberSchema.Type)[],
  users: readonly (typeof OtherUserSchema.Type)[]
) => {
  const [people, others] = Arr.partition(
    Arr.sort(users, ownersFirst),
    (user) => {
      const { id, owner } = user;

      const member = owner
        ? Option.none()
        : Arr.findFirst(members, ({ userId }) => userId === id);

      return owner || Option.isSome(member)
        ? Result.succeed({
            id,
            role: Option.map(member, ({ role }) => role),
            user: Option.some(user),
          })
        : Result.fail(user);
    }
  );

  const gone = Arr.filterMap(members, ({ role, userId }) =>
    Arr.some(users, ({ id }) => id === userId)
      ? Result.failVoid
      : Result.succeed({
          id: userId,
          role: Option.some(role),
          user: Option.none(),
        })
  );

  return { others, people: [...people, ...gone] };
};
