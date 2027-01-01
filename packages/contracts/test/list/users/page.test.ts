import { describe, expect, it } from "@effect/vitest";
import {
  membersFor,
  userRowOf,
  usersFor,
} from "@louver/contracts/list/users/page";
import { ProjectRoleSchema } from "@louver/contracts/project/access";
import { NameSchema } from "@louver/contracts/text";
import { EmailSchema, UserIdSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { createdAt } from "#test/setup/overview.ts";

const names = [
  "Anna Zimmer",
  "anna zimmer",
  "Bea Anna",
  "Mia 10",
  "Mia 9",
  "Ömer Yılmaz",
  "Zoë Öztürk",
] as const;

const DraftSchema = Schema.Struct({
  canSignIn: Schema.Boolean,
  email: Schema.Literals(["anna", "mia", "zoe"]),
  name: Schema.Literals(names),
  owner: Schema.Boolean,
});

type Draft = typeof DraftSchema.Type;

const personOf = ({ email, name, ...draft }: Draft, index: number) => ({
  ...draft,
  createdAt,
  email: EmailSchema.make(`${email}-${index}@example.com`),
  id: UserIdSchema.make(Str.padStart(String(index), 3, "0")),
  name: NameSchema.make(name),
  twoFactorEnabled: false,
});

type Person = ReturnType<typeof personOf>;

const mia = (name: Draft["name"], index: number) =>
  personOf({ name, canSignIn: true, email: "mia", owner: false }, index);

const queries = {
  "": [],
  " anna  zimmer ": [/anna/iu, /zimmer/iu],
  "@example.com": [/@example\.com/u],
  anna: [/anna/iu],
  "mia 9": [/mia/iu, /\b9/u],
  "mia-9@example.com": [/mia/iu, /\b9@example\.com/u],
  "omer example": [/ömer/iu, /example/u],
  "ozturk zoe": [/öztürk/iu, /zo[eë]/iu],
};

const isHit = (query: keyof typeof queries, { email, name }: Person) =>
  Arr.every(queries[query], (word) => word.test(name) || word.test(email));

const phraseOf = Fn.flow(
  Str.toLowerCase,
  Str.trim,
  Str.replaceAll(/[\s-]+/gu, " ")
);

const rankFor = (query: string, { email, name }: Person) => {
  const wanted = phraseOf(query);
  const texts = Arr.map([name, email], (text) => phraseOf(text));

  if (wanted === "" || Arr.contains(texts, wanted)) {
    return 0;
  }

  return Arr.some(texts, (text) => Str.startsWith(wanted)(text)) ? 1 : 2;
};

const { compare } = new Intl.Collator("de", {
  numeric: true,
  sensitivity: "base",
});

describe(usersFor, () => {
  it.effect.prop(
    "has the first of all users that fit: the exact name or email, then those that start with it, then the rest, each by name",
    {
      drafts: Schema.Array(DraftSchema).check(Schema.isMaxLength(12)),
      query: Schema.Literals([
        "",
        " anna  zimmer ",
        "@example.com",
        "anna",
        "mia 9",
        "mia-9@example.com",
        "omer example",
        "ozturk zoe",
      ]),
      rows: Schema.Int.check(Schema.isBetween({ maximum: 13, minimum: 1 })),
    },
    ({ drafts, query, rows }) =>
      Effect.sync(() => {
        const everybody = Arr.map(drafts, (draft, index) =>
          personOf(draft, index)
        );

        const fitting = Arr.sort(
          Arr.filter(everybody, (person) => isHit(query, person)),
          Order.combineAll([
            Order.mapInput(Order.Number, (person: Person) =>
              rankFor(query, person)
            ),
            Order.make<Person>((one, other) =>
              Num.sign(compare(one.name, other.name))
            ),
            Order.mapInput(Order.String, ({ id }: Person) => id),
          ])
        );

        const owners = Arr.filter(
          everybody,
          ({ canSignIn, owner }) => canSignIn && owner
        );

        expect(
          usersFor(Arr.reverse(everybody), { language: "de", query, rows })
        ).toStrictEqual({
          count: fitting.length,
          lastOwner:
            owners.length === 1
              ? Option.map(Arr.head(owners), ({ id, name }) => ({ id, name }))
              : Option.none(),
          people: Arr.take(fitting, rows),
          total: drafts.length,
        });
      })
  );

  it("finds a number that is only in the email, after the one with this name", () => {
    const { people } = usersFor(
      [mia("Mia 10", 9), mia("Mia 10", 8), mia("Mia 9", 7)],
      { language: "de", query: "mia 9", rows: 50 }
    );

    expect(Arr.map(people, ({ email }) => email)).toStrictEqual([
      "mia-7@example.com",
      "mia-9@example.com",
    ]);
  });
});

const MemberDraftSchema = Schema.Struct({
  ...DraftSchema.fields,
  isGone: Schema.Boolean,
  role: Schema.NullOr(ProjectRoleSchema),
});

describe(membersFor, () => {
  it.effect.prop(
    "has the owners and members that fit, the best hits first, then the owners before the members, and removed accounts at the end",
    {
      drafts: Schema.Array(MemberDraftSchema).check(Schema.isMaxLength(12)),
      query: Schema.Literals(["", " anna  zimmer ", "mia 9", "ozturk zoe"]),
      rows: Schema.Int.check(Schema.isBetween({ maximum: 13, minimum: 1 })),
    },
    ({ drafts, query, rows }) =>
      Effect.sync(() => {
        const all = Arr.map(drafts, ({ isGone, role, ...draft }, index) => ({
          isGone,
          role,
          ...personOf(draft, index),
        }));

        const here = Arr.filter(all, ({ isGone }) => !isGone);

        const gone = Arr.flatMap(all, ({ id, isGone, role }) =>
          isGone && role !== null ? [{ id, role }] : []
        );

        const fitting = Arr.sort(
          Arr.filter(here, (person) => isHit(query, person)),
          Order.combineAll([
            Order.mapInput(Order.Number, (person: (typeof here)[number]) =>
              rankFor(query, person)
            ),
            Order.mapInput(
              Order.flip(Order.Boolean),
              ({ owner }: Person) => owner
            ),
            Order.make<Person>((one, other) =>
              Num.sign(compare(one.name, other.name))
            ),
            Order.mapInput(Order.String, ({ id }: Person) => id),
          ])
        );

        const expected = [
          ...Arr.map(fitting, ({ email, id, name, owner, role }) => ({
            id,
            role: owner ? Option.none() : Option.fromNullOr(role),
            user: Option.some({ email, name }),
          })),
          ...Arr.map(query === "" ? gone : [], ({ id, role }) => ({
            id,
            role: Option.some(role),
            user: Option.none(),
          })),
        ];

        expect(
          membersFor(Arr.reverse(here), Arr.reverse(gone), {
            language: "de",
            query,
            rows,
          })
        ).toStrictEqual({
          count: expected.length,
          rows: Arr.take(expected, rows),
          total: here.length + gone.length,
        });
      })
  );
});

const RoleSchema = Schema.Struct({
  project: Schema.Literals(["Kiosk", "Bakery", "Shop"]).pipe(
    Schema.decodeTo(NameSchema)
  ),
  role: ProjectRoleSchema,
});

describe(userRowOf, () => {
  it.effect.prop(
    "has at most three roles, or two and the number of the others, the strongest first",
    {
      owner: Schema.Boolean,
      roles: Schema.Array(RoleSchema).check(Schema.isMaxLength(6)),
    },
    ({ owner, roles }) =>
      Effect.sync(() => {
        const person = personOf(
          { canSignIn: true, email: "mia", name: "Mia 9", owner },
          0
        );

        const known = owner ? [] : roles;

        const strongestFirst = Arr.flatMap(
          ["admin", "editor", "viewer"],
          (role) => Arr.filter(known, (one) => one.role === role)
        );

        const isShort = known.length <= 3;

        expect(userRowOf(person, roles)).toStrictEqual({
          ...person,
          moreRoles: isShort ? 0 : known.length - 2,
          roles: isShort ? strongestFirst : Arr.take(strongestFirst, 2),
        });
      })
  );
});
