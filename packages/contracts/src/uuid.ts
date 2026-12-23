import * as Schema from "effect/Schema";

export const UuidSchema = Schema.String.check(
  Schema.isUUID(7),
  Schema.isLowercased()
);
