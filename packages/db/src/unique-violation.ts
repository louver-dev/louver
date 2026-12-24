import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Cause from "effect/Cause";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as SqlError from "effect/sql/SqlError";
import * as Str from "effect/String";

export class UniqueViolation extends Schema.TaggedError<
  UniqueViolation,
  { readonly brand: unique symbol }
>()("UniqueViolation", {}) {}

export const isUniqueViolation = ({ cause }: EffectDrizzleQueryError) => {
  const error = Cause.isCause(cause) ? Cause.squash(cause) : cause;

  if (!SqlError.isSqlError(error)) {
    return false;
  }

  const { reason } = error;

  return (
    Predicate.isTagged(reason, "UniqueViolation") ||
    (Predicate.isError(reason.cause) &&
      Str.includes(reason.cause.message, "UNIQUE constraint failed"))
  );
};
