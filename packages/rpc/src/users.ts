import { Forbidden } from "@louver/contracts/access";
import {
  PasswordLinkSchema,
  PasswordSchema,
} from "@louver/contracts/credentials";
import { AlreadySetUp, LastOwner } from "@louver/contracts/owner";
import { NameSchema } from "@louver/contracts/text";
import {
  EmailSchema,
  EmailTaken,
  UserNotFound,
  UserSchema,
} from "@louver/contracts/user";
import { Schema, Struct } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";

import { Authenticated } from "#rpc/authenticated.ts";

const { id: userId, owner } = UserSchema.fields;

const newUser = { email: EmailSchema, name: NameSchema };

/** The calls that set up a new installation. They do not need a session. */
export const SetupRpcs = RpcGroup.make(
  Rpc.make("isDone", { success: Schema.Boolean }),
  Rpc.make("run", {
    error: Schema.Union([AlreadySetUp]),
    payload: { ...newUser, password: PasswordSchema },
    success: UserSchema,
  })
).prefix("setup.");

/** The calls that manage users. `rename` changes the name of the signed-in user. `create`, `createPasswordLink`, `setOwner`, and `remove` need an owner. */
export const UserRpcs = RpcGroup.make(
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
)
  .prefix("users.")
  .middleware(Authenticated);
