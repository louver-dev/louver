import { Schema } from "effect";

export const KeySchema = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u, {
    expected:
      "a key of 1 to 128 letters, digits, dots, underscores or hyphens that starts with a letter or digit",
  })
);

export const recordByKey = <Value extends Schema.Constraint>(value: Value) =>
  Schema.Record(Schema.String, value).check(Schema.isPropertyNames(KeySchema));

export const EntityKeySchema = KeySchema.pipe(Schema.brand("EntityKey"));

export type EntityKey = typeof EntityKeySchema.Type;

export class KeyTaken extends Schema.TaggedError<
  KeyTaken,
  { readonly brand: unique symbol }
>()("KeyTaken", {}) {}
