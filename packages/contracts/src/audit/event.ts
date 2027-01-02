import * as Schema from "effect/Schema";

import {
  EnvironmentIdSchema,
  FlagIdSchema,
  ProjectIdSchema,
  SdkKeyIdSchema,
} from "#contracts/id.ts";
import { UuidSchema } from "#contracts/internal/uuid.ts";
import { EntityKeySchema } from "#contracts/key.ts";
import { ProjectRoleSchema } from "#contracts/project/access.ts";
import { AttributeRefSchema } from "#contracts/sdk/contexts.ts";
import { SdkKeySchema } from "#contracts/sdk/key.ts";
import { SegmentIdSchema } from "#contracts/segment/id.ts";
import { AccessLimitsSchema } from "#contracts/user/access-limits.ts";
import { AccessTokenIdSchema } from "#contracts/user/access-token.ts";
import { AssistantIdSchema } from "#contracts/user/assistant.ts";
import { UserIdSchema } from "#contracts/user/user.ts";

import { EntryTimesSchema } from "./entry-times.ts";

const project = { projectId: ProjectIdSchema };
const environment = { ...project, environmentId: EnvironmentIdSchema };

const inEnvironment = {
  ...environment,
  environmentKey: Schema.optionalKey(EntityKeySchema),
};

const sdkKey = {
  ...inEnvironment,
  sdkKeyId: SdkKeyIdSchema,
  kind: Schema.optionalKey(SdkKeySchema.fields.kind),
  lastCharacters: Schema.optionalKey(SdkKeySchema.fields.lastCharacters),
};

const attribute = { ...project, ...AttributeRefSchema.fields };

const user = {
  userId: UserIdSchema,
  userName: Schema.optionalKey(Schema.String),
};

const accessToken = { ...user, accessTokenId: AccessTokenIdSchema };
const assistant = { ...user, assistantId: AssistantIdSchema };
const limits = { limits: Schema.optionalKey(AccessLimitsSchema) };
const member = { ...project, ...user };
const flag = { ...project, flagId: FlagIdSchema };
const segment = { ...project, segmentId: SegmentIdSchema };
const revision = { revision: Schema.Natural };
const withKey = { key: Schema.optionalKey(EntityKeySchema) };
const aboutProject = { ...project, ...withKey };
const aboutEnvironment = { ...environment, ...withKey };
const aboutFlag = { ...flag, ...withKey };
const aboutSegment = { ...segment, ...withKey };

/** What somebody changed. `key` is the key of the project, environment, flag, or segment that the event is about, so you can name it after somebody deleted it. `environmentKey` and `userName` do the same for the environment and the person of an event. Old events do not have all of these fields. If your app has its own users, no event has a `userName`. After `user.nameRemoved`, no entry has the name of this user any more. `contextKey.deleted` says in how many flags, segments and older versions of the project somebody deleted a key that an app sends, but not which key. `attribute.entered` and `attribute.deleted` are about an attribute that somebody entered or deleted in the dashboard, and not about what an app describes. They do not say which values it has. */
export const AuditEventSchema = Schema.TaggedUnion({
  "project.created": aboutProject,
  "project.renamed": aboutProject,
  "project.deleted": aboutProject,
  "environment.created": aboutEnvironment,
  "environment.renamed": aboutEnvironment,
  "environment.adminsOnlySet": {
    ...aboutEnvironment,
    adminsOnly: Schema.Boolean,
  },
  "environment.deleted": aboutEnvironment,
  "member.set": { ...member, role: ProjectRoleSchema },
  "member.removed": member,
  "sdkKey.created": sdkKey,
  "sdkKey.deleted": sdkKey,
  "attribute.entered": attribute,
  "attribute.deleted": attribute,
  "flag.created": aboutFlag,
  "flag.updated": aboutFlag,
  "flag.deleted": aboutFlag,
  "flagConfig.saved": { ...inEnvironment, ...aboutFlag, ...revision },
  "segment.created": aboutSegment,
  "segment.updated": aboutSegment,
  "segment.deleted": aboutSegment,
  "segmentConfig.saved": { ...inEnvironment, ...aboutSegment, ...revision },
  "contextKey.deleted": {
    ...aboutProject,
    flags: Schema.Natural,
    olderVersions: Schema.Natural,
    segments: Schema.Natural,
  },
  "user.created": user,
  "user.renamed": user,
  "user.ownerSet": { ...user, owner: Schema.Boolean },
  "user.passwordLinkCreated": user,
  "user.passwordLinkUsed": user,
  "user.passwordChanged": user,
  "user.signedIn": {
    ...user,
    method: Schema.Literals(["password", "appCode", "backupCode"]),
  },
  "user.twoFactorSet": { ...user, enabled: Schema.Boolean },
  "user.backupCodesRenewed": user,
  "user.removed": user,
  "user.nameRemoved": user,
  "user.dataRequested": user,
  "accessToken.created": { ...accessToken, ...limits },
  "accessToken.deleted": accessToken,
  "accessToken.limited": { ...accessToken, limits: AccessLimitsSchema },
  "assistant.connected": { ...assistant, ...limits },
  "assistant.disconnected": assistant,
  "assistant.limited": { ...assistant, limits: AccessLimitsSchema },
  "mailBrand.saved": {},
  "auditLog.timesSet": EntryTimesSchema.fields,
});

/** What an event is about. A saved configuration is about its flag or its segment. Sign-ins have their own subject, because there are many more of them than other events about users. */
export const AuditSubjectSchema = Schema.Literals([
  "project",
  "environment",
  "member",
  "sdkKey",
  "attribute",
  "flag",
  "segment",
  "user",
  "signIn",
  "accessToken",
  "assistant",
  "mail",
  "auditLog",
]);

export type AuditSubject = typeof AuditSubjectSchema.Type;

const subjects = {
  "project.created": "project",
  "project.renamed": "project",
  "project.deleted": "project",
  "environment.created": "environment",
  "environment.renamed": "environment",
  "environment.adminsOnlySet": "environment",
  "environment.deleted": "environment",
  "member.set": "member",
  "member.removed": "member",
  "sdkKey.created": "sdkKey",
  "sdkKey.deleted": "sdkKey",
  "attribute.entered": "attribute",
  "attribute.deleted": "attribute",
  "flag.created": "flag",
  "flag.updated": "flag",
  "flag.deleted": "flag",
  "flagConfig.saved": "flag",
  "segment.created": "segment",
  "segment.updated": "segment",
  "segment.deleted": "segment",
  "segmentConfig.saved": "segment",
  "contextKey.deleted": "project",
  "user.created": "user",
  "user.renamed": "user",
  "user.ownerSet": "user",
  "user.passwordLinkCreated": "user",
  "user.passwordLinkUsed": "user",
  "user.passwordChanged": "user",
  "user.signedIn": "signIn",
  "user.twoFactorSet": "user",
  "user.backupCodesRenewed": "user",
  "user.removed": "user",
  "user.nameRemoved": "user",
  "user.dataRequested": "user",
  "accessToken.created": "accessToken",
  "accessToken.deleted": "accessToken",
  "accessToken.limited": "accessToken",
  "assistant.connected": "assistant",
  "assistant.disconnected": "assistant",
  "assistant.limited": "assistant",
  "mailBrand.saved": "mail",
  "auditLog.timesSet": "auditLog",
} satisfies Record<(typeof AuditEventSchema.Type)["_tag"], AuditSubject>;

/** Tells what an event is about. */
export const subjectOf = ({
  _tag,
}: Pick<typeof AuditEventSchema.Type, "_tag">) => subjects[_tag];

export const AuditRecordIdSchema = UuidSchema.pipe(
  Schema.brand("AuditRecordId")
);

/** An entry of the audit log. `actorName` is the name that the person had at the time of the change. It is `null` in old entries, if somebody took the name out after they removed the user, and if Louver does not manage the users. */
export const AuditRecordSchema = Schema.Struct({
  id: AuditRecordIdSchema,
  createdAt: Schema.Date,
  actorId: Schema.NullOr(Schema.String),
  actorName: Schema.NullOr(Schema.String),
  event: AuditEventSchema,
});
