import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Command from "effect/ui/Command";
import * as Router from "effect/ui/Router";

import { AppRoute } from "../routes.ts";
import { Session } from "./services/session.ts";

/** Ends the session of this browser and opens the sign-in. */
export class SignOut extends Command.Service<SignOut>()("session/SignOut", {
  args: {},
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { load } = yield* Router.Router;
      const { signOut } = yield* Session;

      return () =>
        signOut.pipe(
          Effect.ignore,
          Effect.andThen(load(AppRoute.SignIn.href()))
        );
    })
  ).pipe(Layer.provide(Session.layer));
}
