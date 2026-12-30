import { isStorable } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/** A text in the address of a page. */
export const TextSchema = Schema.String.check(isStorable);

/** The number of one version in a history. The first version is 1. */
export const RevisionSchema = Schema.FiniteFromString.check(
  Schema.isInt(),
  Schema.isGreaterThan(0)
);

/** Several values in the address of a page, as in `?tag=a&tag=b`. None is an empty array. */
export const severalOf = <S extends Schema.Constraint>(item: S) =>
  Schema.Array(item).pipe(Schema.withDecodingDefaultKey(Effect.succeed([])));
