import * as Effect from "effect/Effect";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";

import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";

import { Answer } from "./tab-session.ts";

/** Asks the server who is signed in now, also if `GetCurrentUser` is still fresh. */
export class AskUser extends Command.Service<AskUser>()("session/AskUser", {
  args: {},
  success: Answer,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      GetCurrentUser,
      (load) => () =>
        Query.invalidate(GetCurrentUser).pipe(
          Effect.andThen(GetCurrentUser.get({})),
          Effect.map(({ id }) => Answer.Somebody({ userId: id })),
          Effect.catchTag("Unauthorized", () =>
            Effect.succeed(Answer.Nobody())
          ),
          Effect.orElseSucceed(() => Answer.Silence()),
          Effect.provideService(GetCurrentUser, load)
        )
    )
  );
}
