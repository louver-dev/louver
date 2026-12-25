import type { MemberSchema } from "@louver/contracts/project/member";
import type { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as AsyncResult from "effect/reactivity/AsyncResult";

/**
 * Tells if a person may change flags and segments. While the members are unknown the answer is no,
 * and yes if they cannot be read, because then the server decides.
 */
export const canEdit = (
  user: typeof UserSchema.Type,
  members: AsyncResult.AsyncResult<
    readonly (typeof MemberSchema.Type)[],
    unknown
  >
) =>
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
