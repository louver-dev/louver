import { AuditFilterSchema } from "@louver/contracts/audit/filter";
import {
  AccessQuestionSchema,
  AssistantsPageSchema,
  TokensPageSchema,
} from "@louver/contracts/list/access/answer";
import { RowCountSchema, SameSchema } from "@louver/contracts/list/answer";
import { SearchQuestionSchema } from "@louver/contracts/list/question";
import { UserPageSchema } from "@louver/contracts/list/users/answer";
import {
  MemberPageSchema,
  MembersQuestionSchema,
} from "@louver/contracts/list/users/members";
import {
  PeoplePageSchema,
  PeoplePurposeSchema,
  PeopleQuestionSchema,
} from "@louver/contracts/list/users/people";
import { NewNameSchema } from "@louver/contracts/new-text";
import { Forbidden } from "@louver/contracts/project/access";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { AccessLimitsSchema } from "@louver/contracts/user/access-limits";
import {
  AccessTokenIdSchema,
  AccessTokenNotFound,
  AccessTokenSchema,
  AccessTokenSecretSchema,
} from "@louver/contracts/user/access-token";
import {
  AssistantIdSchema,
  AssistantNotFound,
} from "@louver/contracts/user/assistant";
import {
  PasswordLinkSchema,
  PasswordSchema,
} from "@louver/contracts/user/credentials";
import { LanguageSchema } from "@louver/contracts/user/language";
import { LastOwner } from "@louver/contracts/user/owner";
import { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import {
  AlreadySetUp,
  SetupCodeSchema,
  WrongSetupCode,
} from "@louver/contracts/user/setup";
import { UserStillExists } from "@louver/contracts/user/still-exists";
import {
  ExpiryInPast,
  ExpirySchema,
  ExpiryTooLate,
} from "@louver/contracts/user/token-expiry";
import {
  EmailSchema,
  EmailTaken,
  UserNotFound,
  UserSchema,
} from "@louver/contracts/user/user";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

import { Authenticated } from "./authenticated.ts";

const { id: userId, owner } = UserSchema.fields;

const newUser = { email: EmailSchema, name: NewNameSchema };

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
  Rpc.make("page", {
    error: Forbidden,
    payload: {
      ...SearchQuestionSchema.fields,
      known: Schema.optionalKey(UserPageSchema.fields.digest),
      rows: RowCountSchema,
    },
    success: Schema.Union([UserPageSchema, SameSchema]),
  }),
  Rpc.make("ofProject", {
    error: ProjectNotFound,
    payload: {
      ...MembersQuestionSchema.fields,
      known: Schema.optionalKey(MemberPageSchema.fields.digest),
      rows: RowCountSchema,
    },
    success: Schema.Union([MemberPageSchema, SameSchema]),
  }),
  Rpc.make("find", {
    error: Schema.Union([Forbidden, ProjectNotFound]),
    payload: {
      ...PeopleQuestionSchema.fields,
      known: Schema.optionalKey(PeoplePageSchema.fields.digest),
      rows: RowCountSchema,
    },
    success: Schema.Union([PeoplePageSchema, SameSchema]),
  }),
  Rpc.make("names", {
    error: Schema.Union([Forbidden, ProjectNotFound]),
    payload: {
      ids: AuditFilterSchema.fields.actorIds.schema,
      purpose: PeoplePurposeSchema,
    },
    success: MentionedPeopleSchema,
  }),
  Rpc.make("create", {
    error: Schema.Union([EmailTaken, Forbidden]),
    payload: { ...newUser, language: LanguageSchema, owner },
    success: Schema.Struct({
      isMailed: Schema.Boolean,
      link: PasswordLinkSchema,
      user: UserSchema,
    }),
  }),
  Rpc.make("rename", {
    error: UserNotFound,
    payload: { name: NewNameSchema },
    success: UserSchema,
  }),
  Rpc.make("createPasswordLink", {
    error: Schema.Union([Forbidden, UserNotFound]),
    payload: { language: LanguageSchema, userId },
    success: Schema.Struct({
      isMailed: Schema.Boolean,
      link: PasswordLinkSchema,
    }),
  }),
  Rpc.make("setOwner", {
    error: Schema.Union([Forbidden, LastOwner, UserNotFound]),
    payload: { owner, userId },
    success: UserSchema,
  }),
  Rpc.make("removeTwoFactor", {
    error: Schema.Union([Forbidden, UserNotFound]),
    payload: { userId },
  }),
  Rpc.make("remove", {
    error: Schema.Union([Forbidden, LastOwner, UserNotFound]),
    payload: { userId },
  }),
  Rpc.make("removeWithName", {
    error: Schema.Union([Forbidden, LastOwner]),
    payload: { userId },
  }),
  Rpc.make("removeName", {
    error: Schema.Union([Forbidden, UserStillExists]),
    payload: { userId },
  })
).prefix("users.");

const accessTokens = RpcGroup.make(
  Rpc.make("page", {
    payload: {
      ...AccessQuestionSchema.fields,
      known: Schema.optionalKey(TokensPageSchema.fields.digest),
      rows: RowCountSchema,
    },
    success: Schema.Union([TokensPageSchema, SameSchema]),
  }),
  Rpc.make("create", {
    error: Schema.Union([ExpiryInPast, ExpiryTooLate, UserNotFound]),
    payload: {
      expiresAt: ExpirySchema,
      limits: AccessLimitsSchema,
      name: NewNameSchema,
    },
    success: Schema.Struct({
      secret: AccessTokenSecretSchema,
      token: AccessTokenSchema,
    }),
  }),
  Rpc.make("limit", {
    error: AccessTokenNotFound,
    payload: {
      accessTokenId: AccessTokenIdSchema,
      limits: AccessLimitsSchema,
    },
  }),
  Rpc.make("delete", {
    error: AccessTokenNotFound,
    payload: { accessTokenId: AccessTokenIdSchema },
  })
).prefix("accessTokens.");

const assistants = RpcGroup.make(
  Rpc.make("page", {
    payload: {
      ...AccessQuestionSchema.fields,
      known: Schema.optionalKey(AssistantsPageSchema.fields.digest),
      rows: RowCountSchema,
    },
    success: Schema.Union([AssistantsPageSchema, SameSchema]),
  }),
  Rpc.make("limit", {
    error: AssistantNotFound,
    payload: { assistantId: AssistantIdSchema, limits: AccessLimitsSchema },
  }),
  Rpc.make("disconnect", {
    error: AssistantNotFound,
    payload: { assistantId: AssistantIdSchema },
  })
).prefix("assistants.");

/** The calls that manage users, access tokens, and assistants. `users.rename` changes the name of the signed-in user. `users.page`, `users.create`, `users.createPasswordLink`, `users.setOwner`, `users.removeTwoFactor`, `users.remove`, `users.removeWithName`, and `users.removeName` need an owner. `users.removeName` takes the name of a removed user out of the audit log, and nobody can undo it. `users.removeWithName` removes a user and does the same, both or none of them. `users.removeTwoFactor` is for a user who lost the authenticator app: they sign in with only the password again. It fails with `Forbidden` for the own account. `users.page` answers with the first `rows` users that fit the search, each with their strongest roles, and says how many fit. The best hits come first, and the others follow by name. If its answer is still the one with the digest `known`, it only says `Same`. `users.ofProject` does the same for the people who can open a project, for everybody who can open it too: first its owners, and then its members, with their roles. `users.find` does the same for a field in which somebody picks a person, with only what the field shows. `users.names` finds the names of up to 30 people, and leaves out the ones that `users.find` cannot find for the same `purpose`. The `accessTokens` and `assistants` calls manage the tokens and the connected assistants of the signed-in user. `accessTokens.page` and `assistants.page` answer with the first `rows` that fit the search, the oldest first, and the token page includes expired tokens. Each row has a label, which is not the same for two rows with the same name, and says how many of its chosen projects the user can see, with the name if it is only one. The `limit` calls change what a token or an assistant can do. */
export const UserRpcs = users
  .merge(accessTokens, assistants)
  .middleware(Authenticated);
