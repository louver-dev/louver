import * as Schema from "effect/Schema";

import { AuditSubjectSchema } from "./audit-event.ts";
import { EnvironmentIdSchema } from "./id.ts";
import { isStorable } from "./text.ts";

const maxFilterValues = 30;
const isShortList = Schema.isMaxLength(maxFilterValues);

/** Selects entries of the audit log. An entry must match every list, and one value of a list is enough. A list that is missing or empty selects everything. Each list has at most 30 values. */
export const AuditFilterSchema = Schema.Struct({
  actorIds: Schema.optionalKey(
    Schema.Array(Schema.String.check(isStorable)).check(isShortList)
  ),
  environmentIds: Schema.optionalKey(
    Schema.Array(EnvironmentIdSchema).check(isShortList)
  ),
  subjects: Schema.optionalKey(
    Schema.Array(AuditSubjectSchema).check(isShortList)
  ),
});
