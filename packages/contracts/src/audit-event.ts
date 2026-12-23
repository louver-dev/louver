import * as Schema from "effect/Schema";

import { ProjectRoleSchema } from "#contracts/access.ts";
import {
  EnvironmentIdSchema,
  FlagIdSchema,
  ProjectIdSchema,
  SdkKeyIdSchema,
} from "#contracts/id.ts";
import { AccessTokenIdSchema } from "#contracts/users/access-token.ts";
import { UserIdSchema } from "#contracts/users/user.ts";

const project = { projectId: ProjectIdSchema };
const environment = { ...project, environmentId: EnvironmentIdSchema };
const sdkKey = { ...environment, sdkKeyId: SdkKeyIdSchema };
const user = { userId: UserIdSchema };
const accessToken = { ...user, accessTokenId: AccessTokenIdSchema };
const member = { ...project, ...user };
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
  "user.created": user,
  "user.renamed": user,
  "user.ownerSet": { ...user, owner: Schema.Boolean },
  "user.passwordLinkCreated": user,
  "user.removed": user,
  "accessToken.created": accessToken,
  "accessToken.deleted": accessToken,
});
