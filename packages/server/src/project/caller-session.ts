import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";

/** Fails when the session of the caller is over. By default, the caller has no session that can end. */
export const CallerSession = Context.Reference<
  Effect.Effect<void, Unauthorized>
>("@louver/server/project/caller-session/CallerSession", {
  defaultValue: () => Effect.void,
});

/** Checks in the transaction of a change that the session of the caller did not end after the request came in. If it did, the change fails with `refusal`, which it also has for a caller without access. */
export const requireSession = <E>(refusal: () => E) =>
  Effect.flatten(CallerSession).pipe(Effect.mapError(refusal));
