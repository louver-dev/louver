import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Struct from "effect/Struct";

import { itemSearch } from "#contracts/list/item-search.ts";
import { nameOrder } from "#contracts/list/name-order.ts";
import type { SearchQuestionSchema } from "#contracts/list/question.ts";
import { plain } from "#contracts/list/search.ts";
import { ProjectRoleSchema } from "#contracts/project/access.ts";

import type { RoleInProjectSchema, UserRowSchema } from "./answer.ts";
import { PeoplePurposeSchema } from "./people.ts";
import type { PeopleQuestionSchema } from "./people.ts";

/** A user in the list, before anybody knows their roles. */
export type Person = Omit<typeof UserRowSchema.Type, "moreRoles" | "roles">;

type Named = Pick<Person, "id" | "name">;

/** A search for the first `rows` of a list. */
export type FirstRows = typeof SearchQuestionSchema.Type & {
  readonly rows: number;
};

const textsOf = Fn.memoize(({ email, name }: Named & Pick<Person, "email">) => {
  const names = [plain(name), plain(email)];

  return { all: names, names };
});

const nameOnly = Fn.memoize(({ name }: Named) => {
  const names = [plain(name)];

  return { all: names, names };
});

const orderIn = (language: FirstRows["language"]) =>
  Order.combine(
    Order.mapInput(nameOrder(language), ({ name }: Named) => name),
    Order.mapInput(Order.String, ({ id }: Named) => id)
  );

const orders = { de: orderIn("de"), en: orderIn("en") };

const firstOf = <Someone extends Named>(
  people: readonly Someone[],
  { language, query, rows }: FirstRows,
  texts: Parameters<typeof itemSearch<Someone>>[1]
) => {
  const { bestFirst, fits } = itemSearch(query, texts);

  const found = Arr.sort(
    Arr.filter(people, (person) => fits(person)),
    orders[language]
  );

  return {
    count: found.length,
    people: Arr.take(bestFirst(found), rows),
    total: people.length,
  };
};

/**
 * The first `rows` of the users that fit a search, sorted by name. The search looks at the name and the
 * email. The user with exactly this name or email comes first, and then the ones whose name or email
 * starts with it. `lastOwner` comes from all users.
 */
export const usersFor = (everybody: readonly Person[], question: FirstRows) => {
  const owners = Arr.filter(
    everybody,
    ({ canSignIn, owner }) => canSignIn && owner
  );

  return {
    ...firstOf(everybody, question, textsOf),
    lastOwner: Arr.head(owners).pipe(
      Option.filter(() => owners.length === 1),
      Option.map(Struct.pick(["id", "name"]))
    ),
  };
};

const { LogOfInstallation, NewMember } = PeoplePurposeSchema.guards;

/** Whether a search with this `purpose` can find somebody. `inProject` has the ids of the people who belong to its project. */
export const canBeFound =
  (purpose: typeof PeoplePurposeSchema.Type, inProject: ReadonlySet<string>) =>
  ({ id, owner }: Pick<Person, "id" | "owner">) =>
    LogOfInstallation(purpose) ||
    (owner || inProject.has(id)) !== NewMember(purpose);

/**
 * The first `rows` of the people that fit the purpose and the text of a search, in the order of
 * `usersFor`. `inProject` has the ids of the people who belong to the project of the purpose.
 */
export const peopleFor = (
  everybody: readonly Pick<Person, "email" | "id" | "name" | "owner">[],
  inProject: ReadonlySet<string>,
  { purpose, ...question }: FirstRows & typeof PeopleQuestionSchema.Type
) => {
  const isNew = NewMember(purpose);

  const { people, ...about } = firstOf(
    Arr.filter(everybody, canBeFound(purpose, inProject)),
    question,
    isNew ? textsOf : nameOnly
  );

  return {
    ...about,
    rows: Arr.map(people, ({ email, id, name }) =>
      isNew ? { email, id, name } : { id, name }
    ),
  };
};

const mostRoles = 3;

const strongestFirst = Arr.reverse(ProjectRoleSchema.literals);

/** A user with their strongest roles. Roles of the same strength keep the order that they have in `roles`. */
export const userRowOf = (
  person: Person,
  roles: readonly (typeof RoleInProjectSchema.Type)[]
) => {
  const sorted = person.owner
    ? []
    : Arr.sortWith(
        roles,
        ({ role }) => strongestFirst.indexOf(role),
        Order.Number
      );

  const shown =
    sorted.length > mostRoles ? Arr.take(sorted, mostRoles - 1) : sorted;

  return {
    ...person,
    moreRoles: sorted.length - shown.length,
    roles: shown,
  } satisfies typeof UserRowSchema.Type;
};
