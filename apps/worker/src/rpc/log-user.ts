import { AuthenticatedLayer } from "@louver/auth/rpc";
import { Authenticated } from "@louver/rpc/authenticated";
import { CurrentUser } from "@louver/rpc/current-user";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { set } from "evlog/effect";

const logUser = Effect.flatMap(CurrentUser, ({ id, name }) =>
  set({ user: { id, name } })
);

/** Runs each call as the signed-in user, and adds the id and the name of the user to the log entry of the request. */
export const AuthenticatedInLog = Layer.effect(
  Authenticated,
  Authenticated.pipe(
    Effect.map(
      (authenticated) => (handler, options) =>
        authenticated(Effect.andThen(logUser, handler), options)
    )
  )
).pipe(Layer.provide(AuthenticatedLayer));
