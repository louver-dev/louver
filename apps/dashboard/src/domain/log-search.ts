import { AuditSubjectSchema } from "@louver/contracts/audit-event";
import { EntityKeySchema } from "@louver/contracts/key";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { TextSchema, severalOf } from "./search-fields.ts";

/** What the address of the audit log says about it: who changed something, in which environments, what the change is about, and whether the log is that of the project or of the whole installation. */
export const LogSearchSchema = Schema.Struct({
  about: severalOf(AuditSubjectSchema),
  env: severalOf(EntityKeySchema),
  person: severalOf(TextSchema),
  scope: Schema.Literals(["installation", "project"]).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed("project" as const))
  ),
});

export type LogSearch = typeof LogSearchSchema.Type;

/** The filters of the audit log, in their order on the page. */
export const LogFilterSchema = Schema.Literals(["person", "about", "env"]);

export type LogFilter = typeof LogFilterSchema.Type;

/** What to change in the address to see all changes again. */
export const withoutLogFilters = {
  about: [],
  env: [],
  person: [],
} satisfies Pick<LogSearch, LogFilter>;

/** Whether a filter leaves changes out. */
export const isLogFiltered = (search: LogSearch) =>
  Arr.some(LogFilterSchema.literals, (filter) =>
    Arr.isArrayNonEmpty([...search[filter]])
  );
