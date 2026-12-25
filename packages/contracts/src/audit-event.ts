import * as Schema from "effect/Schema";

import {
  EnvironmentIdSchema,
  FlagIdSchema,
  ProjectIdSchema,
  SdkKeyIdSchema,
} from "./id.ts";
import { UuidSchema } from "./internal/uuid.ts";
import { ProjectRoleSchema } from "./project/access.ts";
import { SegmentIdSchema } from "./segment/id.ts";
import { AccessTokenIdSchema } from "./user/access-token.ts";
import { AssistantIdSchema } from "./user/assistant.ts";
import { UserIdSchema } from "./user/user.ts";

const project = { projectId: ProjectIdSchema };
const environment = { ...project, environmentId: EnvironmentIdSchema };
const sdkKey = { ...environment, sdkKeyId: SdkKeyIdSchema };
const user = { userId: UserIdSchema };
const accessToken = { ...user, accessTokenId: AccessTokenIdSchema };
const assistant = { ...user, assistantId: AssistantIdSchema };
const member = { ...project, ...user };
const flag = { ...project, flagId: FlagIdSchema };
const segment = { ...project, segmentId: SegmentIdSchema };

export const AuditEventSchema = Schema.TaggedUnion({
  "project.created": project,
  "project.renamed": project,
  "project.deleted": project,
  "environment.created": environment,
  "environment.renamed": environment,
  "environment.adminsOnlySet": { ...environment, adminsOnly: Schema.Boolean },
  "environment.deleted": environment,
  "member.set": { ...member, role: ProjectRoleSchema },
  "member.removed": member,
  "sdkKey.created": sdkKey,
  "sdkKey.deleted": sdkKey,
  "flag.created": flag,
  "flag.updated": flag,
  "flag.deleted": flag,
  "flagConfig.saved": { ...environment, ...flag, revision: Schema.Natural },
  "segment.created": segment,
  "segment.updated": segment,
  "segment.deleted": segment,
  "segmentConfig.saved": {
    ...environment,
    ...segment,
    revision: Schema.Natural,
  },
  "user.created": user,
  "user.renamed": user,
  "user.ownerSet": { ...user, owner: Schema.Boolean },
  "user.passwordLinkCreated": user,
  "user.removed": user,
  "accessToken.created": accessToken,
  "accessToken.deleted": accessToken,
  "assistant.connected": assistant,
  "assistant.disconnected": assistant,
});

export const AuditRecordIdSchema = UuidSchema.pipe(
  Schema.brand("AuditRecordId")
);

/** An entry of the audit log. */
export const AuditRecordSchema = Schema.Struct({
  id: AuditRecordIdSchema,
  createdAt: Schema.Date,
  actorId: Schema.NullOr(Schema.String),
  event: AuditEventSchema,
});
