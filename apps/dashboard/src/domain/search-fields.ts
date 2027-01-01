import { hasNoSecret, hasNoWholeSecret } from "@louver/contracts/secret";
import { isStorable } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/** A value in the address of a page that a person picks, such as a tag. An address with a secret of Louver is not valid, because browsers and proxies keep addresses. */
export const PickedSchema = Schema.String.check(isStorable, hasNoWholeSecret);

/** The text of a search in the address of a page. An address with a part of a secret is not valid either, because a person can paste one. */
export const SearchTextSchema = Schema.String.check(isStorable, hasNoSecret);

/** The number of one version in a history. The first version is 1. */
export const RevisionSchema = Schema.FiniteFromString.check(
  Schema.isInt(),
  Schema.isGreaterThan(0)
);

/** Several values in the address of a page, as in `?tag=a&tag=b`. None is an empty array. */
export const severalOf = <S extends Schema.Constraint>(item: S) =>
  Schema.Array(item).pipe(Schema.withDecodingDefaultKey(Effect.succeed([])));
