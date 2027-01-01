import * as Order from "effect/Order";
import * as Schema from "effect/Schema";

import { EnvironmentIdSchema, FlagIdSchema } from "#contracts/id.ts";
import { isStorable } from "#contracts/text/text.ts";

import { AuditSubjectSchema } from "./event.ts";
import type { AuditRecordSchema } from "./event.ts";

/** How many values each list of an `AuditFilterSchema` can have. */
export const maxFilterValues = 30;

/** How many entries a page of the audit log has. A shorter page is the last one. */
export const auditPageSize = 50;

/** The order of the audit log. The id of an entry grows with the time of the change. */
export const newestFirst = Order.mapInput(
  Order.flip(Order.String),
  ({ id }: Pick<typeof AuditRecordSchema.Type, "id">) => id
);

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
