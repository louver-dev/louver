import { Forbidden } from "@louver/contracts/access";
import {
  AccessTokenIdSchema,
  AccessTokenNotFound,
  AccessTokenSchema,
  AccessTokenSecretSchema,
} from "@louver/contracts/access-token";
import {
  PasswordLinkSchema,
  PasswordSchema,
} from "@louver/contracts/credentials";
import { LastOwner } from "@louver/contracts/owner";
import {
  AlreadySetUp,
  SetupCodeSchema,
  WrongSetupCode,
} from "@louver/contracts/setup";
import { NameSchema } from "@louver/contracts/text";
import {
  EmailSchema,
  EmailTaken,
  UserNotFound,
  UserSchema,
} from "@louver/contracts/user";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { Authenticated } from "~/authenticated.ts";

const { id: userId, owner } = UserSchema.fields;

const newUser = { email: EmailSchema, name: NameSchema };

/** The calls that set up a new installation. They do not need a session. `setup.run` needs the setup code from the log of the server. */
export const SetupRpcs = RpcGroup.make(
  Rpc.make("isDone", { success: Schema.Boolean }),
  Rpc.make("run", {
    error: Schema.Union([AlreadySetUp, WrongSetupCode]),
    payload: { ...newUser, code: SetupCodeSchema, password: PasswordSchema },
    success: UserSchema,
  })
).prefix("setup.");

const users = RpcGroup.make(
  Rpc.make("current", { success: UserSchema }),
  Rpc.make("list", { success: Schema.Array(UserSchema) }),
  Rpc.make("create", {
    error: Schema.Union([EmailTaken, Forbidden]),
    payload: { ...newUser, owner },
    success: Schema.Struct({ link: PasswordLinkSchema, user: UserSchema }),
  }),
  Rpc.make("rename", {
    error: Schema.Union([UserNotFound]),
    payload: Struct.pick(newUser, ["name"]),
    success: UserSchema,
  }),
  Rpc.make("createPasswordLink", {
    error: Schema.Union([Forbidden, UserNotFound]),
    payload: { userId },
    success: PasswordLinkSchema,
  }),
  Rpc.make("setOwner", {
    error: Schema.Union([Forbidden, LastOwner, UserNotFound]),
    payload: { owner, userId },
    success: UserSchema,
  }),
  Rpc.make("remove", {
    error: Schema.Union([Forbidden, LastOwner, UserNotFound]),
    payload: { userId },
  })
).prefix("users.");

const accessTokens = RpcGroup.make(
  Rpc.make("list", { success: Schema.Array(AccessTokenSchema) }),
  Rpc.make("create", {
    error: Schema.Union([UserNotFound]),
    payload: Struct.pick(newUser, ["name"]),
    success: Schema.Struct({
      secret: AccessTokenSecretSchema,
      token: AccessTokenSchema,
    }),
  }),
  Rpc.make("delete", {
    error: Schema.Union([AccessTokenNotFound]),
    payload: { accessTokenId: AccessTokenIdSchema },
  })
).prefix("accessTokens.");

/** The calls that manage users and access tokens. `users.rename` changes the name of the signed-in user. `users.create`, `users.createPasswordLink`, `users.setOwner`, and `users.remove` need an owner. The `accessTokens` calls manage the tokens of the signed-in user. */
export const UserRpcs = users.merge(accessTokens).middleware(Authenticated);
