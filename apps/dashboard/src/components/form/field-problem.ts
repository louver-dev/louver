import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import type * as Validation from "effect/ui/Validation";

/**
 * Reads what is wrong with a field, for a form whose rules name a problem and not a text. The
 * view then writes the problem in the language of the user.
 */
export const fieldProblem = <P extends string>(problems: Schema.Schema<P>) => {
  const isProblem = Schema.is(problems);

  return (field: Validation.Field<unknown>) =>
    Fn.pipe(
      Predicate.isTagged(field, "Invalid")
        ? Arr.head(field.errors)
        : Option.none(),
      Option.filter(isProblem)
    );
};
