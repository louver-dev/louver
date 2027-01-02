import { queryOf } from "@louver/contracts/list/question";
import { isMatch, isSearch } from "@louver/contracts/list/search";
import { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import * as Arr from "effect/Array";
import * as HashMap from "effect/HashMap";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import type * as Query from "effect/ui/Query";

import { lastAnswer } from "#dashboard/api/known-items.ts";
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

/** The name of a person, with the time of the answer that had it. */
export const HeardNameSchema = Schema.Struct({
  ...MentionedPeopleSchema.value.fields,
  at: Schema.Finite,
});

/** What the page of the log has loaded for its filter for people. */
export interface PersonSearch {
  /** Who was picked when the menu opened or the search changed. */
  readonly chosen: readonly string[];
  /** Who of the `chosen` ones the search can find. Only an owner needs it, because they also get names from outside the project. */
  readonly insiders: Query.Result<typeof FindNames>;
  /** The names that the page remembers. Each query has only the names that it asks for. */
  readonly known: readonly (typeof HeardNameSchema.Type)[];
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

const heardIn = (people: AsyncResult.AsyncResult<readonly Named[], unknown>) =>
  lastAnswer(people).pipe(
    Option.map(({ timestamp, value }) =>
      Arr.map(value, ({ id, name }) => ({ at: timestamp, id, name }))
    ),
    Option.getOrElse(Arr.empty)
  );

/** The newest name of everybody whose name has loaded, by their id. The page keeps the answers of its queries for a while, so each of them can have an older name than another one. */
export const newestNames = ({
  insiders,
  known,
  names,
  people,
}: Pick<PersonSearch, "insiders" | "known" | "names" | "people">) => {
  const oldestFirst = Arr.sortWith(
    [
      ...known,
      ...heardIn(insiders),
      ...people.pipe(
        AsyncResult.map(({ rows }) => rows),
        heardIn
      ),
      ...heardIn(names),
    ],
    ({ at }) => at,
    Order.Number
  );

  return HashMap.fromIterable(
    Arr.map(oldestFirst, (person) => [person.id, person] as const)
  );
};

const withoutUsers = (
  people: PersonSearch["people"],
  users: readonly string[]
) =>
  AsyncResult.map(people, (found) => {
    const rows = Arr.filter(found.rows, ({ id }) => !isIn(users, id));

    return {
      ...found,
      count: found.count - found.rows.length + rows.length,
      rows,
    };
  });

/** What the filter for people is made of. */
export interface PersonOptions extends PersonSearch {
  readonly i18n: Translator;
  /** Who has no name any more. What loaded before can still have it. */
  readonly nameless: readonly string[];
  readonly search: Pick<LogSearch, "person">;
}

const namesFor = (options: PersonOptions) => {
  const newest = newestNames(options);

  return (ids: readonly string[]) =>
    Arr.getSomes(
      Arr.map(ids, (id) =>
        isIn(options.nameless, id) ? Option.none() : HashMap.get(newest, id)
      )
    );
};

interface NamedOptions extends PersonOptions {
  readonly named: (ids: readonly string[]) => readonly Named[];
}

const optionsOf = (options: NamedOptions) => {
  const { chosen, i18n, named, nameless, people, search, typed = "" } = options;
  const fits = isMatch(typed);
  const picked = named(search.person);
  const pinned = named(chosen);

  const rows = people.pipe(
    rowsIn,
    Arr.map(({ id }) => id),
    named
  );

  const unknownName = (id: string) =>
    isIn(nameless, id)
      ? auditLogTexts(i18n).text("removedPerson")
      : i18n.text("unavailable.loading");

  const top = [
    ...pinned,
    ...Arr.filter(picked, ({ id }) => !isAt(pinned, id) && !isAt(rows, id)),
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
    kept: Arr.union(
      Arr.map(top, ({ id }) => id),
      search.person
    ),
    named: Arr.map(hitsFirst, ({ id, name }) => ({ label: name, value: id })),
  };
};

const countMissing = (options: NamedOptions) => {
  const { chosen, insiders, named, people, search, typed = "" } = options;
  const fits = isMatch(typed);
  const rows = rowsIn(people);

  const isOutside = (id: string) =>
    AsyncResult.isSuccess(insiders) &&
    !insiders.waiting &&
    Arr.contains(chosen, id) &&
    !isAt(insiders.value, id);

  const shownBesides = Arr.filter(
    named(Arr.union(chosen, search.person)),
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
  const { i18n, nameless, typed = "" } = loaded;
  const people = withoutUsers(loaded.people, nameless);
  const options = { ...loaded, people, named: namesFor(loaded) };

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
