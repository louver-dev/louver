import { Schema } from "effect";

import {
  EnvironmentIdSchema,
  FlagIdSchema,
  ProjectIdSchema,
} from "#contracts/id.ts";

const project = { projectId: ProjectIdSchema };
const environment = { ...project, environmentId: EnvironmentIdSchema };
const flag = { ...project, flagId: FlagIdSchema };

export const AuditEventSchema = Schema.TaggedUnion({
  "project.created": project,
  "project.renamed": project,
  "project.deleted": project,
  "environment.created": environment,
  "environment.renamed": environment,
  "environment.deleted": environment,
  "flag.created": flag,
  "flag.updated": flag,
  "flag.deleted": flag,
  "flagConfig.saved": { ...environment, ...flag, revision: Schema.Natural },
});
