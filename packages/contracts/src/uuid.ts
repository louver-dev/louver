import { Schema } from "effect";

export const UuidSchema = Schema.String.check(
  Schema.isUUID(7),
  Schema.isLowercased()
);
