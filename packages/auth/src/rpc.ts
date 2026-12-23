import { CurrentUser } from "@louver/rpc/current-user";
import { SetupRpcs, UserRpcs } from "@louver/rpc/users";
import { authenticatedBy } from "@louver/server/rpc";
import { Effect, Layer } from "effect";

import { Auth } from "#auth/auth.ts";
import { Users } from "#auth/users.ts";

export const AuthenticatedLayer = authenticatedBy(
  Effect.gen(function* () {
    const { authenticate } = yield* Auth;
    const { hold, isOwner } = yield* Users;

    return { authenticate, hold, isOwner };
  })
).pipe(Layer.provide(Users.layer));

const setup = SetupRpcs.toLayer(
  Effect.map(Users, ({ isSetUp, setUp }) => ({
    "setup.isDone": () => isSetUp,
    "setup.run": setUp,
  }))
);

const management = UserRpcs.toLayer(
  Effect.map(Users, (users) => ({
    "users.create": users.create,
    "users.createPasswordLink": ({ userId }) =>
      users.createPasswordLink(userId),
    "users.current": () => CurrentUser,
    "users.list": () => users.list,
    "users.rename": ({ name }) =>
      Effect.flatMap(CurrentUser, ({ id }) => users.rename(id, name)),
    "users.remove": ({ userId }) => users.remove(userId),
    "users.setOwner": users.setOwner,
  }))
);

export const UserHandlers = Layer.merge(setup, management).pipe(
  Layer.provide(Users.layer)
);
