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

/** A user in the list, before anybody knows their roles. */
export type Person = Omit<typeof UserRowSchema.Type, "moreRoles" | "roles">;

const textsOf = Fn.memoize(({ email, name }: Person) => {
  const names = [plain(name), plain(email)];

  return { all: names, names };
});

const orderIn = (language: (typeof SearchQuestionSchema.Type)["language"]) =>
  Order.combine(
    Order.mapInput(nameOrder(language), ({ name }: Person) => name),
    Order.mapInput(Order.String, ({ id }: Person) => id)
  );

const orders = { de: orderIn("de"), en: orderIn("en") };

/**
 * The first `rows` of the users that fit a search, sorted by name. The search looks at the name and the
 * email. The user with exactly this name or email comes first, and then the ones whose name or email
 * starts with it. `lastOwner` comes from all users.
 */
export const usersFor = (
  everybody: readonly Person[],
  {
    language,
    query,
    rows,
  }: typeof SearchQuestionSchema.Type & { readonly rows: number }
) => {
  const { bestFirst, fits } = itemSearch(query, textsOf);

  const owners = Arr.filter(
    everybody,
    ({ canSignIn, owner }) => canSignIn && owner
  );

  const found = Arr.sort(
    Arr.filter(everybody, (person) => fits(person)),
    orders[language]
  );

  return {
    count: found.length,
    lastOwner: Arr.head(owners).pipe(
      Option.filter(() => owners.length === 1),
      Option.map(Struct.pick(["id", "name"]))
    ),
    people: Arr.take(bestFirst(found), rows),
    total: everybody.length,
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
