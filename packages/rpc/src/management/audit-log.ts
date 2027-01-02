import { AuditRecordIdSchema } from "@louver/contracts/audit/event";
import { AuditFilterSchema } from "@louver/contracts/audit/filter";
import { ProjectIdSchema } from "@louver/contracts/id";
import { Forbidden } from "@louver/contracts/project/access";
import { ProjectNotFound } from "@louver/contracts/project/project";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

import { NamedRecordSchema } from "#rpc/named-record.ts";

const page = {
  ...AuditFilterSchema.fields,
  before: Schema.optionalKey(AuditRecordIdSchema),
  from: Schema.optionalKey(AuditRecordIdSchema),
};

const success = Schema.Array(NamedRecordSchema);

export const auditLog = RpcGroup.make(
  Rpc.make("ofProject", {
    error: ProjectNotFound,
    payload: { ...page, projectId: ProjectIdSchema },
    success,
  }),
  Rpc.make("ofInstallation", {
    error: Forbidden,
    payload: page,
    success,
  })
).prefix("auditLog.");
