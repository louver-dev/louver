import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";

import { Session } from "./services/session.ts";

/** Ends the session of this browser. The result is `false` when the person is still signed in. */
export class SignOut extends Command.Service<SignOut>()("session/SignOut", {
  args: {},
  success: Schema.Boolean,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Session,
      ({ signOut }) =>
        () =>
          signOut.pipe(
            Effect.as(true),
            Effect.catchTag("Unauthorized", () => Effect.succeed(true)),
            Effect.orElseSucceed(() => false)
          )
    )
  ).pipe(Layer.provide(Session.layer));
}
