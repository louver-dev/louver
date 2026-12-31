import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { KeptDraftsSchema } from "#dashboard/flag-config/drafts/kept-drafts.ts";

const { value: StoredDraftSchema } = KeptDraftsSchema.fields.stored;

const RecordSchema = Schema.Struct({
  ...StoredDraftSchema.fields,
  changedAt: Schema.DateTimeUtc,
  isMissing: Schema.optionalKey(Schema.Boolean),
}).pipe(Schema.toCodecJson, Schema.fromJsonString);

const lifetime = Duration.fromInputUnsafe("30 days");

/** The draft in the `text` that the browser keeps, or nothing if this version cannot read it or nobody has changed it for 30 days. */
export const readDraft = (text: string, now: DateTime.Utc) =>
  Schema.decodeOption(RecordSchema)(text).pipe(
    Option.filter(({ changedAt }) =>
      changedAt.pipe(DateTime.distance(now), Duration.isLessThan(lifetime))
    ),
    Option.map(Struct.omit(["changedAt", "isMissing"]))
  );

/**
 * The text that the browser keeps for a draft. It has `isMissing: false`, because a tab of an earlier
 * version removes a draft without it. Nobody has to believe it: such a tab can also write `true` for a
 * flag that exists.
 */
export const writtenDraft = (
  draft: typeof StoredDraftSchema.Type,
  changedAt: DateTime.Utc
) =>
  Schema.encodeOption(RecordSchema)({ ...draft, changedAt, isMissing: false });
