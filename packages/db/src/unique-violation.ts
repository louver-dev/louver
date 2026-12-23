import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import { Cause, Predicate, Schema } from "effect";
import { isSqlError } from "effect/sql/SqlError";

export class UniqueViolation extends Schema.TaggedError<
  UniqueViolation,
  { readonly brand: unique symbol }
>()("UniqueViolation", {}) {}

export const isUniqueViolation = ({ cause }: EffectDrizzleQueryError) => {
  const error = Cause.isCause(cause) ? Cause.squash(cause) : cause;

  if (!isSqlError(error)) {
    return false;
  }

  const { reason } = error;

  return (
    Predicate.isTagged(reason, "UniqueViolation") ||
    (Predicate.isError(reason.cause) &&
      reason.cause.message.includes("UNIQUE constraint failed"))
  );
};
