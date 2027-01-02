import * as Schema from "effect/Schema";

import { AuditRecordIdSchema } from "#contracts/audit/event.ts";
import { ProjectFlagSchema } from "#contracts/flag/flag.ts";
import { ProjectRoleSchema } from "#contracts/project/access.ts";
import { ProjectSchema } from "#contracts/project/project.ts";
import { AccessTokenSchema } from "#contracts/user/access-token.ts";
import { AssistantSchema } from "#contracts/user/assistant.ts";
import { LanguageSchema } from "#contracts/user/language.ts";
import { UserSchema } from "#contracts/user/user.ts";

const { createdAt } = UserSchema.fields;

const ProjectNameSchema = Schema.Struct({
  id: ProjectSchema.fields.id,
  key: ProjectSchema.fields.key,
  name: ProjectSchema.fields.name,
});

/** What Louver stores about a user, without the audit log, and without what lets somebody sign in, such as the hash of the password. */
export const UserDataSchema = Schema.Struct({
  account: UserSchema,
  /** An owner can do everything in all projects, also without a role. */
  roles: Schema.Array(
    Schema.Struct({ project: ProjectNameSchema, role: ProjectRoleSchema })
  ),
  sessions: Schema.Array(Schema.Struct({ createdAt, expiresAt: Schema.Date })),
  /** The wrong codes since the last right one. After too many of them, Louver takes no code until `lockedUntil`. It is `null` for a user without the key of an authenticator app. A user who started the setup and did not finish it has one. */
  twoFactor: Schema.OptionFromNullOr(
    Schema.Struct({
      wrongCodes: Schema.Natural,
      lockedUntil: Schema.OptionFromNullOr(Schema.Date),
    })
  ),
  accessTokens: Schema.Array(AccessTokenSchema),
  assistants: Schema.Array(AssistantSchema),
  /** The flags that have the user as their maintainer. */
  maintainedFlags: Schema.Array(
    Schema.Struct({
      project: ProjectNameSchema,
      key: ProjectFlagSchema.fields.key,
      name: ProjectFlagSchema.fields.name,
    })
  ),
  /** The mails that Louver did not deliver yet. */
  waitingMails: Schema.Array(
    Schema.Struct({
      kind: Schema.Literals(["passwordChanged", "passwordLink"]),
      language: LanguageSchema,
      createdAt,
    })
  ),
});

const PersonSchema = Schema.Literals(["anotherUser", "thisUser"]);

/** An entry of the audit log for the user whom it mentions. Other people have no name and no id in it. */
export const UserEntrySchema = Schema.Struct({
  createdAt,
  /** Who made the change. It is `null` for the server or an app. */
  by: Schema.OptionFromNullOr(PersonSchema),
  /** Whom the change is about. It is `null` if it is not about a person. */
  about: Schema.OptionFromNullOr(PersonSchema),
  /** The name that this user had at that time. It is `null` if the log does not have it. */
  name: Schema.OptionFromNullOr(Schema.String),
  event: Schema.String,
  details: Schema.Record(Schema.String, Schema.Json),
});

/** Some entries about a user, the oldest first. Without a `next` they are the last ones. */
export const UserEntriesSchema = Schema.Struct({
  entries: Schema.Array(UserEntrySchema),
  next: Schema.Option(AuditRecordIdSchema),
});
