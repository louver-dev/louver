import { Schema } from "effect";

import { ProjectRoleSchema } from "#contracts/access.ts";
import {
  EnvironmentIdSchema,
  FlagIdSchema,
  ProjectIdSchema,
  SdkKeyIdSchema,
} from "#contracts/id.ts";
import { UserIdSchema } from "#contracts/user.ts";

const project = { projectId: ProjectIdSchema };
const environment = { ...project, environmentId: EnvironmentIdSchema };
const sdkKey = { ...environment, sdkKeyId: SdkKeyIdSchema };
const member = { ...project, userId: UserIdSchema };
const flag = { ...project, flagId: FlagIdSchema };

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
});
