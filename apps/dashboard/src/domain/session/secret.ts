import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

const isSecret = (value: unknown): value is Redacted.Redacted =>
  Redacted.isRedacted(value) && value.pipe(Redacted.value, Predicate.isString);

/**
 * A password or a code in the model of a form. The page that the server sends never has it: there
 * it is empty.
 */
export const SecretSchema = Schema.Literal("").pipe(
  Schema.decodeTo(
    Schema.declare(isSecret),
    SchemaTransformation.transform({
      decode: () => Redacted.make(""),
      encode: () => "" as const,
    })
  )
);
