import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";

import { GetCurrentUser } from "./queries/get-current-user.ts";

/** Loads `GetCurrentUser` again. The result is `false` when nobody is signed in, and `true` also when the server does not answer. */
export class AskUser extends Command.Service<AskUser>()("session/AskUser", {
  args: {},
  success: Schema.Boolean,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      GetCurrentUser,
      (load) => () =>
        Query.invalidate(GetCurrentUser).pipe(
          Effect.andThen(GetCurrentUser.get({})),
          Effect.as(true),
          Effect.catchTag("Unauthorized", () => Effect.succeed(false)),
          Effect.orElseSucceed(() => true),
          Effect.provideService(GetCurrentUser, load)
        )
    )
  );
}
