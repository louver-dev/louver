import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";

/** The parts that are not the same in `left` and `right`. */
export const changedParts = <Values extends object, Part extends keyof Values>(
  parts: readonly Part[],
  left: Values,
  right: Values
) => Arr.filter(parts, (part) => !Equal.equals(left[part], right[part]));

/**
 * The parts that a person has sent once they save `form`: the ones that differ from `base`, the
 * revision that the form is based on, and the ones of `earlier` saves. An earlier save can still
 * arrive, and what the person typed stays theirs after a refusal.
 */
export const sentParts = <Values extends object, Part extends keyof Values>(
  parts: readonly Part[],
  {
    base,
    earlier,
    form,
  }: {
    readonly base: Values;
    readonly earlier: Option.Option<{ readonly parts: readonly Part[] }>;
    readonly form: Values;
  }
) =>
  earlier.pipe(
    Option.toArray,
    Arr.flatMap((sent) => sent.parts),
    Arr.union(changedParts(parts, form, base))
  );

/**
 * Compares an open `form` with the revision that is on the `server` now. That is perhaps the one that
 * the person saved, or one of somebody else. `base` is the revision that the form knew until now, and
 * `sent` is what the person saved last, with the `parts` from `sentParts`.
 *
 * - `contested`: the parts that somebody else changed, and the person too. The form keeps its value. What the person has sent counts as theirs, also if `base` had the same value for a while. If they put back the value of `base`, a value that they sent before counts as the one of somebody else, except with `isAnswered`.
 * - `untouched`: the parts that somebody else changed, and the person did not. The form takes the value of the server.
 * - `hasNews`: whether there is any of these.
 * - `hasArrived`: whether the server has every part that the person sent. From then on, `sent` has no `parts` any more.
 * - `isSaved`: whether the person also has nothing in the form that is not on the server.
 *
 * With `isAnswered`, the server says that it saved `sent`, perhaps before the revision that it has
 * now. If a part still has the value that was sent, it is then `untouched`.
 *
 * Without `isAnswered`, only a revision that is different from `base` can bring what the person sent.
 * Somebody who types an old value back and saves it sends what `base` has already.
 */
export const rebaseParts = <Values extends object, Part extends keyof Values>(
  parts: readonly Part[],
  {
    base,
    form,
    isAnswered = false,
    sent,
    server,
  }: {
    readonly base: Values;
    readonly form: Values;
    readonly isAnswered?: boolean;
    readonly sent: Option.Option<{
      readonly parts: readonly Part[];
      readonly values: Values;
    }>;
    readonly server: Values;
  }
) => {
  const wasSent = (part: Part, values: Values) =>
    Option.exists(
      sent,
      (save) =>
        Arr.contains(save.parts, part) &&
        Equal.equals(save.values[part], values[part])
    );

  const moved = changedParts(parts, server, base);
  const different = changedParts(parts, form, server);

  const replaced = Arr.filter(
    different,
    (part) => isAnswered && wasSent(part, form)
  );

  const typed = changedParts(parts, form, base);

  const isOwnSave = (part: Part) =>
    wasSent(part, server) && (isAnswered || Arr.contains(typed, part));

  const fromOthers = Arr.filter(
    Arr.difference(different, replaced),
    (part) => Arr.contains(moved, part) && !isOwnSave(part)
  );

  const contested = Arr.filter(
    fromOthers,
    (part) =>
      Arr.contains(typed, part) || wasSent(part, form) || wasSent(part, server)
  );

  const untouched = [...replaced, ...Arr.difference(fromOthers, contested)];

  const hasArrived =
    isAnswered ||
    Option.exists(sent, (save) =>
      Arr.every(save.parts, (part) => moved.length > 0 && wasSent(part, server))
    );

  return {
    contested,
    hasArrived,
    untouched,
    hasNews: contested.length + untouched.length > 0,
    isSaved: hasArrived && different.length === untouched.length,
  };
};
