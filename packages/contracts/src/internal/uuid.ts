import * as Schema from "effect/Schema";

const versionWithTime = 7;

export const UuidSchema = Schema.String.check(
  Schema.isUUID(versionWithTime),
  Schema.isLowercased()
);
