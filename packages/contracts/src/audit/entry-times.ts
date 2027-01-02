import * as Schema from "effect/Schema";

/** How long an entry of the audit log stays. */
export const EntryTimeSchema = Schema.Literals([
  "30 days",
  "90 days",
  "180 days",
  "365 days",
  "730 days",
  "1825 days",
  "forever",
]);

/** How long the entries of the audit log stay, in all projects. `signIns` is for the sign-ins, and `others` for everything else. */
export const EntryTimesSchema = Schema.Struct({
  signIns: EntryTimeSchema,
  others: EntryTimeSchema,
});

/** The times that an owner changes. A time that is missing stays as it is. */
export const ChangedTimesSchema = Schema.Struct({
  signIns: Schema.optionalKey(EntryTimeSchema),
  others: Schema.optionalKey(EntryTimeSchema),
});

/** What counts until an owner changes it. */
export const defaultEntryTimes: typeof EntryTimesSchema.Type = {
  signIns: "90 days",
  others: "forever",
};
