import { Authenticated } from "@louver/rpc/authenticated";
import { CurrentUser } from "@louver/rpc/current-user";
import { MailRpcs } from "@louver/rpc/mails";
import { UserDataRpcs } from "@louver/rpc/user-data";
import { SetupRpcs, UserRpcs } from "@louver/rpc/users";
import { Access } from "@louver/server/access";
import { Actor } from "@louver/server/actor";
import { CallerSession } from "@louver/server/caller-session";
import { RolesOf } from "@louver/server/maintainer";
import { HoldUser } from "@louver/server/members";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { AccessList } from "#auth/access-list/access-list.ts";
import { Auth } from "#auth/session/auth.ts";
import { UserData } from "#auth/user-data/user-data.ts";
import { ProjectPeople } from "#auth/user-list/project-people.ts";
import { UserList } from "#auth/user-list/user-list.ts";
import { AccessTokens } from "#auth/user/access-tokens.ts";
import { Assistants } from "#auth/user/assistants.ts";
import { MailSettings } from "#auth/user/mail-settings.ts";
import { Setup } from "#auth/user/setup.ts";
import { TwoFactor } from "#auth/user/two-factor.ts";
import { Users } from "#auth/user/users.ts";

/** Runs each call as the signed-in user. An owner can do everything. All other users need a role in the project. A call that fails after the session ended fails with `Unauthorized`. */
export const AuthenticatedLayer = Layer.effect(
  Authenticated,
  Effect.gen(function* () {
    const { authenticate } = yield* Auth;
    const { hold, rolesOf } = yield* Users;

    return (handler, { headers }) =>
      Effect.flatMap(authenticate(headers), (user) =>
        Effect.provideContext(
          Effect.tapError(handler, () => authenticate(headers)),
          Context.make(CurrentUser, user).pipe(
            Context.add(Actor, user.id),
            Context.add(Access, { roles: rolesOf(user.id) }),
            Context.add(CallerSession, Effect.asVoid(authenticate(headers))),
            Context.add(HoldUser, hold),
            Context.add(RolesOf, rolesOf)
          )
        )
      );
  })
).pipe(Layer.provide(Users.layer));

const setup = SetupRpcs.toLayer(
  Effect.map(Setup, ({ isDone, run }) => ({
    "setup.isDone": () => isDone,
    "setup.run": run,
  }))
);

const mails = MailRpcs.toLayer(
  Effect.map(MailSettings, ({ load, saveBrand, sendTest }) => ({
    "mails.saveBrand": saveBrand,
    "mails.sendTest": ({ language }) =>
      Effect.flatMap(CurrentUser, (user) => sendTest(user, language)),
    "mails.settings": () => load,
  }))
).pipe(Layer.provide(MailSettings.layer));

const userData = UserDataRpcs.toLayer(
  Effect.map(UserData, ({ entries, load }) => ({
    "userData.entries": entries,
    "userData.load": ({ userId }) => load(userId),
  }))
).pipe(Layer.provide(UserData.layer));

const management = UserRpcs.toLayer(
  Effect.gen(function* () {
    const accessList = yield* AccessList;
    const accessTokens = yield* AccessTokens;
    const assistants = yield* Assistants;
    const projectPeople = yield* ProjectPeople;
    const twoFactor = yield* TwoFactor;
    const userList = yield* UserList;
    const users = yield* Users;

    return {
      "accessTokens.create": (token) =>
        Effect.flatMap(CurrentUser, ({ id }) => accessTokens.create(id, token)),
      "accessTokens.delete": ({ accessTokenId }) =>
        Effect.flatMap(CurrentUser, ({ id }) =>
          accessTokens.delete(id, accessTokenId)
        ),
      "accessTokens.limit": ({ accessTokenId, limits }) =>
        Effect.flatMap(CurrentUser, ({ id }) =>
          accessTokens.limit(id, accessTokenId, limits)
        ),
      "accessTokens.page": (question) =>
        Effect.flatMap(CurrentUser, ({ id }) =>
          accessList.tokens(id, question)
        ),
      "assistants.disconnect": ({ assistantId }) =>
        Effect.flatMap(CurrentUser, ({ id }) =>
          assistants.disconnect(id, assistantId)
        ),
      "assistants.limit": ({ assistantId, limits }) =>
        Effect.flatMap(CurrentUser, ({ id }) =>
          assistants.limit(id, assistantId, limits)
        ),
      "assistants.page": (question) =>
        Effect.flatMap(CurrentUser, ({ id }) =>
          accessList.assistants(id, question)
        ),
      "users.create": users.create,
      "users.createPasswordLink": users.createPasswordLink,
      "users.current": () => CurrentUser,
      "users.find": userList.find,
      "users.names": userList.names,
      "users.ofProject": projectPeople.page,
      "users.page": userList.page,
      "users.rename": ({ name }) =>
        Effect.flatMap(CurrentUser, ({ id }) => users.rename(id, name)),
      "users.remove": ({ userId }) => users.remove(userId),
      "users.removeName": ({ userId }) => users.removeName(userId),
      "users.removeTwoFactor": ({ userId }) => twoFactor.remove(userId),
      "users.removeWithName": ({ userId }) => users.removeWithName(userId),
      "users.setOwner": users.setOwner,
    };
  })
);

export const UserHandlers = Layer.mergeAll(
  setup,
  mails,
  userData,
  management
).pipe(
  Layer.provide([
    AccessList.layer,
    AccessTokens.layer,
    Assistants.layer,
    ProjectPeople.layer,
    TwoFactor.layer,
    UserList.layer,
    Users.layer,
  ])
);
