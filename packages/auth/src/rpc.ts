import { CurrentUser } from "@louver/rpc/current-user";
import { SetupRpcs, UserRpcs } from "@louver/rpc/users";
import { authenticatedBy } from "@louver/server/rpc";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Auth } from "~/session/auth.ts";
import { AccessTokens } from "~/user/access-tokens.ts";
import { Setup } from "~/user/setup.ts";
import { Users } from "~/user/users.ts";

export const AuthenticatedLayer = authenticatedBy(
  Effect.gen(function* () {
    const { authenticate } = yield* Auth;
    const { hold, rolesOf } = yield* Users;

    return { authenticate, hold, rolesOf };
  })
).pipe(Layer.provide(Users.layer));

const setup = SetupRpcs.toLayer(
  Effect.map(Setup, ({ isDone, run }) => ({
    "setup.isDone": () => isDone,
    "setup.run": run,
  }))
);

const management = UserRpcs.toLayer(
  Effect.gen(function* () {
    const accessTokens = yield* AccessTokens;
    const users = yield* Users;

    return {
      "accessTokens.create": ({ name }) =>
        Effect.flatMap(CurrentUser, ({ id }) => accessTokens.create(id, name)),
      "accessTokens.delete": ({ accessTokenId }) =>
        Effect.flatMap(CurrentUser, ({ id }) =>
          accessTokens.delete(id, accessTokenId)
        ),
      "accessTokens.list": () =>
        Effect.flatMap(CurrentUser, ({ id }) => accessTokens.list(id)),
      "users.create": users.create,
      "users.createPasswordLink": ({ userId }) =>
        users.createPasswordLink(userId),
      "users.current": () => CurrentUser,
      "users.list": () => users.list,
      "users.rename": ({ name }) =>
        Effect.flatMap(CurrentUser, ({ id }) => users.rename(id, name)),
      "users.remove": ({ userId }) => users.remove(userId),
      "users.setOwner": users.setOwner,
    };
  })
);

export const UserHandlers = Layer.merge(setup, management).pipe(
  Layer.provide([AccessTokens.layer, Users.layer])
);
