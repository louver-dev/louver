import { queryOf } from "@louver/contracts/list/question";
import { isMatch, isSearch } from "@louver/contracts/list/search";
import type { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Query from "effect/ui/Query";

import {
  loadStatus,
  withoutValue,
} from "#dashboard/components/page-state/load.ts";
import type { LogSearch } from "#dashboard/domain/log-search.ts";
import type { FindNames } from "#dashboard/projects/queries/project/find-names.ts";
import type { FindPeople } from "#dashboard/projects/queries/project/find-people.ts";
import { auditLogTexts } from "#dashboard/texts/areas/audit-log/audit-log-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { isIn } from "./name-removal/removal.ts";

/** What the page of the log has loaded for its filter for people. */
export interface PersonSearch {
  /** Who was picked when the menu opened or the search changed, with their names. */
  readonly chosen: typeof MentionedPeopleSchema.Type;
  /** Who of the `chosen` ones the search can find. Only an owner needs it, because they also get names from outside the project. */
  readonly insiders: Query.Result<typeof FindNames>;
  readonly names: Query.Result<typeof FindNames>;
  readonly people: Query.Result<typeof FindPeople>;
  /** What the person looks for, or nothing while the menu is closed. */
  readonly typed: string | undefined;
}

const isAt = (people: readonly { readonly id: string }[], wanted: string) =>
  Arr.some(people, ({ id }) => id === wanted);

interface Named {
  readonly id: string;
  readonly name: string;
}

const withOthers = (first: readonly Named[], others: readonly Named[]) => [
  ...first,
  ...Arr.filter(others, ({ id }) => !isAt(first, id)),
];

const rowsIn = (people: PersonSearch["people"]) =>
  AsyncResult.value(people).pipe(
    Option.map(({ rows }) => rows),
    Option.getOrElse(Arr.empty)
  );

/** The people that the log filters by, with their names as far as they are known. */
export const pickedPeople = (
  picked: LogSearch["person"],
  { chosen, names, people }: Omit<PersonSearch, "insiders" | "typed">
) => {
  const known = [
    ...AsyncResult.getOrElse(names, Arr.empty),
    ...rowsIn(people),
    ...chosen,
  ];

  return Arr.flatMap(picked, (wanted) =>
    Arr.findFirst(known, ({ id }) => id === wanted).pipe(
      Option.map(({ id, name }) => ({ id, name })),
      Option.toArray
    )
  );
};

const withoutUsers = (
  { chosen, names, people }: Omit<PersonSearch, "insiders" | "typed">,
  users: readonly string[]
) => {
  const others = <Person extends { readonly id: string }>(
    known: readonly Person[]
  ) => Arr.filter(known, ({ id }) => !isIn(users, id));

  return {
    chosen: others(chosen),
    names: AsyncResult.map(names, others),
    people: AsyncResult.map(people, (found) => {
      const rows = others(found.rows);

      return {
        ...found,
        count: found.count - found.rows.length + rows.length,
        rows,
      };
    }),
  };
};

/** What the filter for people is made of. */
export interface PersonOptions extends PersonSearch {
  readonly i18n: Translator;
  /** Who has no name any more. What loaded before can still have it. */
  readonly nameless: readonly string[];
  readonly search: Pick<LogSearch, "person">;
}

const optionsOf = (options: PersonOptions) => {
  const { chosen, i18n, nameless, people, search, typed = "" } = options;
  const fits = isMatch(typed);
  const rows = rowsIn(people);
  const picked = pickedPeople(search.person, options);

  const unknownName = (id: string) =>
    isIn(nameless, id)
      ? auditLogTexts(i18n).text("removedPerson")
      : i18n.text("unavailable.loading");

  const top = [
    ...chosen,
    ...Arr.filter(picked, ({ id }) => !isAt(chosen, id) && !isAt(rows, id)),
    ...Arr.flatMap(search.person, (id) =>
      isAt(picked, id) ? [] : [{ id, name: unknownName(id) }]
    ),
  ];

  const hitsFirst = Arr.sortWith(
    isSearch(typed) ? withOthers(rows, top) : withOthers(top, rows),
    ({ name }) => !fits(name),
    Order.Boolean
  );

  return {
    kept: Arr.map(top, ({ id }) => id),
    named: Arr.map(hitsFirst, ({ id, name }) => ({ label: name, value: id })),
  };
};

const countMissing = (options: PersonOptions) => {
  const { chosen, insiders, people, search, typed = "" } = options;
  const fits = isMatch(typed);
  const rows = rowsIn(people);

  const isOutside = (id: string) =>
    AsyncResult.isSuccess(insiders) &&
    !insiders.waiting &&
    isAt(chosen, id) &&
    !isAt(insiders.value, id);

  const shownBesides = Arr.filter(
    withOthers(chosen, pickedPeople(search.person, options)),
    ({ id, name }) => !isAt(rows, id) && fits(name) && !isOutside(id)
  );

  return AsyncResult.value(people).pipe(
    Option.map(({ count }) => count - rows.length - shownBesides.length),
    Option.getOrElse(() => 0)
  );
};

/**
 * The options of the filter for people. While nobody types, the ones who were picked when the menu
 * opened come first. While somebody types, the ones who fit come first, so the first option is a hit.
 * Everybody who is picked stays in the list, also after their account is gone, so the person can take them back.
 */
export const personOptions = (loaded: PersonOptions) => {
  const options = { ...loaded, ...withoutUsers(loaded, loaded.nameless) };
  const { i18n, people, typed = "" } = options;
  const { kept, named } = optionsOf(options);
  const isFailed = AsyncResult.isFailure(people);
  const isAnswered = !isFailed && !people.waiting;
  const status = loadStatus(isAnswered ? people : withoutValue(people));

  const none = i18n.text(
    status === "ready" ? "flags.filter.none" : `unavailable.${status}`
  );

  const answer = AsyncResult.value(people);
  const hasAnswer = Option.isSome(answer);

  const isForTyped = Option.exists(
    answer,
    ({ question }) => question.query === queryOf(typed)
  );

  const missing = countMissing(options);

  const missingNote = i18n.text(
    isSearch(typed) ? "flags.filter.moreLetters" : "flags.filter.more",
    { count: missing }
  );

  const answeredNote = missing > 0 ? missingNote : undefined;

  return {
    named,
    more: {
      kept,
      none,
      isLate: isSearch(typed) && !isForTyped,
      note: hasAnswer && !isFailed ? answeredNote : none,
    },
  };
};
