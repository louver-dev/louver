import * as Schema from "effect/Schema";

import { AuditSubjectSchema } from "./audit-event.ts";
import { EnvironmentIdSchema, FlagIdSchema } from "./id.ts";
import { isStorable } from "./text.ts";

/** How many values each list of an `AuditFilterSchema` can have. */
export const maxFilterValues = 30;

/** How many entries a page of the audit log has. A shorter page is the last one. */
export const auditPageSize = 50;

const isShortList = Schema.isMaxLength(maxFilterValues);

/** Selects entries of the audit log. An entry must match every list, and one value of a list is enough. A list that is missing or empty selects everything. Each list has at most 30 values. */
export const AuditFilterSchema = Schema.Struct({
  actorIds: Schema.optionalKey(
    Schema.Array(Schema.String.check(isStorable)).check(isShortList)
  ),
  environmentIds: Schema.optionalKey(
    Schema.Array(EnvironmentIdSchema).check(isShortList)
  ),
  flagIds: Schema.optionalKey(Schema.Array(FlagIdSchema).check(isShortList)),
  subjects: Schema.optionalKey(
    Schema.Array(AuditSubjectSchema).check(isShortList)
  ),
});
