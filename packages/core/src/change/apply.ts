import type { Problem } from "#core/check/check.ts";
import { inside } from "#core/check/check.ts";
import { isSame } from "#core/is-same.ts";
import { own } from "#core/own.ts";
import type { SavedFlags } from "#core/saved/flags.ts";
import { isSaved } from "#core/saved/is-saved.ts";
import { isText } from "#core/scalar.ts";

import { ForbiddenError } from "./forbidden-error.ts";
import { InvalidChangeError } from "./invalid-change-error.ts";
import type { Texts } from "./limits.ts";
import { findLongTexts, findManyVariants } from "./limits.ts";
import type { ChangeRecord, GivenPerson, Person, Step } from "./step.ts";

type Changed = ChangeRecord["changed"];

const rank = { admin: 2, editor: 1, viewer: 0 };

const howChanged = <Entry>(
  before: Readonly<Record<string, Entry>>,
  after: Readonly<Record<string, Entry>>,
  key: string
) => {
  if (!Object.hasOwn(before, key)) {
    return "added";
  }

  if (!Object.hasOwn(after, key)) {
    return "deleted";
  }

  return isSame(before[key], after[key]) ? undefined : "changed";
};

const compare = <Entry>(
  what: Changed[number]["what"],
  before: Readonly<Record<string, Entry>>,
  after: Readonly<Record<string, Entry>>
) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap(
    (key) => {
      const how = howChanged(before, after, key);

      return how === undefined
        ? []
        : [{ how, key, what } satisfies Changed[number]];
    }
  );

const asWritten = (edited: SavedFlags) => {
  const problems: Problem[] = [];

  const report = (problem: Problem) => {
    problems.push(problem);
  };

  if (!isSaved(edited, report)) {
    throw new InvalidChangeError(problems);
  }

  const written = JSON.stringify(edited);
  const read: unknown = JSON.parse(written);

  if (!isSaved(read, report)) {
    throw new InvalidChangeError(problems);
  }

  return read;
};

const problemsOfChange = (
  { key, what }: Changed[number],
  before: SavedFlags,
  after: SavedFlags
) => {
  if (what === "flag") {
    const at = inside("flags", key);
    const [old, flag] = [own(before.flags, key), own(after.flags, key)];

    if (flag === undefined) {
      return [];
    }

    return [
      ...findLongTexts(at, flag, old),
      ...findManyVariants(at, flag, old),
      ...(old === undefined || old.salt === flag.salt
        ? []
        : [
            {
              at: inside(at, "salt"),
              problem: "cannot change, because other users would get the value",
            },
          ]),
    ];
  }

  const entries = what === "segment" ? "segments" : "sdkKeys";
  const entry = own<Texts>(after[entries], key);

  return entry === undefined
    ? []
    : findLongTexts(
        inside(entries, key),
        entry,
        own<Texts>(before[entries], key)
      );
};

const nextOf = (saved: SavedFlags, edited: SavedFlags, changed: Changed) => {
  const next = asWritten({ ...edited, version: saved.version + 1 });

  const problems = changed.flatMap((entry) =>
    problemsOfChange(entry, saved, next)
  );

  if (problems.length > 0) {
    throw new InvalidChangeError(problems);
  }

  return next;
};

const assertPerson: (person: GivenPerson) => asserts person is Person = ({
  id,
  role,
}) => {
  if (!isText(id) || id === "") {
    throw new InvalidChangeError([
      { at: "person.id", problem: "is missing. Use the id of the person" },
    ]);
  }

  if (role === undefined || !Object.hasOwn(rank, role)) {
    throw new InvalidChangeError([
      { at: "person.role", problem: "is not viewer, editor or admin" },
    ]);
  }
};

/**
 * Applies a step to the saved flags. Every change goes through here.
 *
 * @param saved - The flags before the change.
 * @param step - What to change.
 * @param by - Who changes it, and when.
 * @returns The next flags and what changed, or `undefined` if nothing changes. It throws a `ForbiddenError` if the role is too low, and an `InvalidChangeError` if the person or the result does not fit.
 */
export const apply = (
  saved: SavedFlags,
  step: Step,
  { at, person }: { readonly at: Date; readonly person: GivenPerson }
) => {
  assertPerson(person);

  const isAllowed = rank[person.role] >= rank[step.needs];

  if (!isAllowed) {
    throw new ForbiddenError(step.needs);
  }

  const edited = step.next(saved);

  const changed = [
    ...compare("flag", saved.flags, edited.flags),
    ...compare("segment", saved.segments, edited.segments),
    ...compare("sdkKey", saved.sdkKeys, edited.sdkKeys),
  ];

  return changed.length === 0
    ? undefined
    : {
        change: { at, changed, by: person.id } satisfies ChangeRecord,
        next: nextOf(saved, edited, changed),
      };
};
