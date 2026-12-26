import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";

/**
 * Compares a form with a save that arrived while it was open, which was perhaps the one of the person.
 * `known` are the values that are no news: the ones that the person opened first, and the ones that
 * they sent. `untouched` are the parts that take over the new value, because the person did not change
 * them. `contested` are the parts that the person and somebody else changed, to a different value.
 * With `isSaved`, the form says what is saved now.
 */
export const rebaseParts = <Values, Part extends keyof Values>(
  parts: readonly Part[],
  {
    known,
    mine,
    now,
  }: {
    readonly known: Arr.NonEmptyReadonlyArray<Values>;
    readonly mine: Values;
    readonly now: Values;
  }
) => {
  const before = Arr.headNonEmpty(known);

  const changed = Arr.filter(
    parts,
    (part) => !Equal.equals(mine[part], now[part])
  );

  const news = Arr.filter(
    changed,
    (part) =>
      !Arr.some(known, (version) => Equal.equals(version[part], now[part]))
  );

  const untouched = Arr.filter(news, (part) =>
    Equal.equals(mine[part], before[part])
  );

  return {
    contested: Arr.difference(news, untouched),
    hasNews: Arr.isReadonlyArrayNonEmpty(news),
    isSaved: changed.length === untouched.length,
    untouched,
  };
};
