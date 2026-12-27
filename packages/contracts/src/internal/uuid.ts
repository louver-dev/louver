import * as Schema from "effect/Schema";

const lowercaseUuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export const UuidSchema = Schema.String.check(
  Schema.isPattern(lowercaseUuid, {
    expected: "a lowercase UUID v7",
    toJsonSchema: () => ({ format: "uuid", pattern: lowercaseUuid.source }),
  })
);
