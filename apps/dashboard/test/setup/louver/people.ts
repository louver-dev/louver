import { SameSchema } from "@louver/contracts/list/answer";
import type { SearchQuestionSchema } from "@louver/contracts/list/question";
import { UserPageSchema } from "@louver/contracts/list/users/answer";
import { userRowOf, usersFor } from "@louver/contracts/list/users/page";
import { Forbidden } from "@louver/contracts/project/access";
import type { MemberSchema } from "@louver/contracts/project/member";
import type { ProjectSchema } from "@louver/contracts/project/project";
import type { ListedUserSchema } from "@louver/contracts/user/listed-user";
import { LastOwner } from "@louver/contracts/user/owner";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import {
  EmailTaken,
  UserIdSchema,
  UserNotFound,
} from "@louver/contracts/user/user";
import type { UserId, UserSchema } from "@louver/contracts/user/user";
import { CurrentUser } from "@louver/rpc/current-user";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Hash from "effect/Hash";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as Struct from "effect/Struct";

import { jonas, lena, mira, tom } from "#test/setup/kiosk.ts";

import type { HandlersOf } from "./calls.ts";

/** The token of every link for a password. */
export const linkToken = "token-of-the-link";

export interface PeopleStart {
  /** Everyone before somebody else changed the users. The first list still shows it. */
  readonly before?: readonly (typeof UserSchema.Type)[];
  /** Who has not set a password yet. */
  readonly invited?: UserId;
  /** Everyone who can sign in. */
  readonly people?: readonly (typeof UserSchema.Type)[];
  /** Whether Louver sends invitations by mail. */
  readonly sendsMails?: boolean;
  /** Who is signed in. */
  readonly user?: typeof UserSchema.Type;
}

const everyone = [jonas, lena, mira, tom];

/** Everyone who can sign in. `names` has their names, and `signedIn` gives the user of a request, or fails without a session. */
export const startPeople = Effect.fnUntraced(function* (
  {
    before,
    invited,
    people = everyone,
    sendsMails = false,
    user = lena,
  }: PeopleStart,
  isSignedIn: (cookies?: string) => Effect.Effect<boolean>
) {
  const currentId = yield* Ref.make(user.id);

  const all = yield* Ref.make(
    Arr.map(people, (person) => (person.id === user.id ? user : person))
  );

  const outdated = yield* Ref.make(Option.fromUndefinedOr(before));

  const newId = UserIdSchema.make("new");

  const canSignIn = ({ id }: typeof UserSchema.Type) =>
    id !== invited && id !== newId;

  const find = Effect.fnUntraced(function* (id: UserId) {
    const everybody = yield* Ref.get(all);

    return Arr.findFirst(everybody, (person) => person.id === id);
  });

  const signedIn = Effect.fnUntraced(function* (cookies?: string) {
    const current = yield* currentId.pipe(Ref.get, Effect.flatMap(find));

    return Option.isSome(current) && (yield* isSignedIn(cookies))
      ? current.value
      : yield* new Unauthorized();
  });

  const asOwner = Effect.filterOrFail(
    CurrentUser,
    ({ owner }) => owner,
    () => new Forbidden({ needs: "owner" })
  );

  const change = Effect.fnUntraced(function* (
    id: UserId,
    next: (person: typeof UserSchema.Type) => typeof UserSchema.Type
  ) {
    yield* Ref.update(
      all,
      Arr.map((person) => (person.id === id ? next(person) : person))
    );

    const changed = yield* find(id);

    return yield* Effect.fromOption(
      changed,
      () => new UserNotFound({ userId: id })
    );
  });

  const known = (id: UserId) => change(id, Fn.identity);

  const requireOtherOwner = Effect.fnUntraced(function* (id: UserId) {
    const everybody = yield* Ref.get(all);

    const hasOther = Arr.some(
      everybody,
      (person) => person.owner && person.id !== id && canSignIn(person)
    );

    return hasOther ? undefined : yield* new LastOwner();
  });

  const listed = Ref.getAndSet(outdated, Option.none()).pipe(
    Effect.flatMap(
      Option.match({ onNone: () => Ref.get(all), onSome: Effect.succeed })
    ),
    Effect.map(
      Arr.map((person) => ({ ...person, canSignIn: canSignIn(person) }))
    )
  );

  const link = DateTime.now.pipe(
    Effect.map((now) => ({
      expiresAt: now.pipe(DateTime.add({ days: 3 }), DateTime.toDateUtc),
      token: Redacted.make(linkToken),
    }))
  );

  const handlers = {
    "users.create": Effect.fnUntraced(function* ({
      language: _language,
      ...details
    }) {
      yield* asOwner;

      const everybody = yield* Ref.get(all);

      const isTaken = Arr.some(
        everybody,
        ({ email }) => email === details.email
      );

      if (isTaken) {
        return yield* new EmailTaken();
      }

      const created = {
        ...details,
        createdAt: yield* DateTime.nowAsDate,
        id: newId,
        twoFactorEnabled: false,
      };

      yield* Ref.update(all, Arr.append(created));

      return { isMailed: sendsMails, link: yield* link, user: created };
    }),
    "users.createPasswordLink": (payload) =>
      asOwner.pipe(
        Effect.andThen(known(payload.userId)),
        Effect.andThen(link),
        Effect.map((created) => ({ isMailed: sendsMails, link: created }))
      ),
    "users.current": () => CurrentUser,
    "users.list": () => listed,
    "users.remove": Effect.fnUntraced(function* (payload) {
      yield* asOwner;

      yield* requireOtherOwner(payload.userId);

      yield* known(payload.userId);

      yield* Ref.update(
        all,
        Arr.filter(({ id }) => id !== payload.userId)
      );
    }),
    "users.removeTwoFactor": (payload) =>
      asOwner.pipe(
        Effect.filterOrFail(
          ({ id }) => id !== payload.userId,
          () => new Forbidden({ needs: "owner" })
        ),
        Effect.andThen(
          change(payload.userId, Struct.assign({ twoFactorEnabled: false }))
        ),
        Effect.asVoid
      ),
    "users.rename": Effect.fnUntraced(function* (next) {
      const { id } = yield* CurrentUser;

      return yield* Effect.orDie(change(id, Struct.assign(next)));
    }),
    "users.setOwner": Effect.fnUntraced(function* (payload) {
      yield* asOwner;

      if (!payload.owner) {
        yield* requireOtherOwner(payload.userId);
      }

      return yield* change(
        payload.userId,
        Struct.assign({ owner: payload.owner })
      );
    }),
  } satisfies Omit<HandlersOf<"users">, "users.page">;

  const setTwoFactor = (twoFactorEnabled: boolean) =>
    currentId.pipe(
      Ref.get,
      Effect.flatMap((id) => change(id, Struct.assign({ twoFactorEnabled }))),
      Effect.orDie
    );

  return {
    handlers,
    sendsMails,
    setTwoFactor,
    signedIn,
    everybody: listed,
    names: all.pipe(
      Ref.get,
      Effect.map(Arr.map(({ id, name }) => [id, name] as const)),
      Effect.map((entries) => new Map<string, string>(entries))
    ),
    needsCode: currentId.pipe(
      Ref.get,
      Effect.flatMap(find),
      Effect.map(Option.exists((person) => person.twoFactorEnabled))
    ),
    signInAs: ({ id }: typeof UserSchema.Type) => Ref.set(currentId, id),
  };
});

/** Answers the list of all users, for owners. */
export const userListHandlers = <E, R>(options: {
  readonly everybody: Effect.Effect<readonly (typeof ListedUserSchema.Type)[]>;
  readonly members: Effect.Effect<readonly (typeof MemberSchema.Type)[]>;
  readonly projects: Effect.Effect<
    readonly (typeof ProjectSchema.Type)[],
    E,
    R
  >;
}) => ({
  "users.page": Effect.fnUntraced(function* ({
    known,
    ...question
  }: typeof SearchQuestionSchema.Type & {
    readonly known?: string | undefined;
    readonly rows: number;
  }) {
    const { owner } = yield* CurrentUser;

    if (!owner) {
      return yield* new Forbidden({ needs: "owner" });
    }

    const everybody = yield* options.everybody;
    const members = yield* options.members;
    const projects = yield* options.projects;

    const { people, ...about } = usersFor(
      Arr.map(everybody, (person) => ({
        ...person,
        twoFactorEnabled: person.twoFactorEnabled === true,
      })),
      question
    );

    const roles = Arr.flatMap(projects, ({ id, name }) =>
      Arr.map(
        Arr.filter(members, ({ projectId }) => projectId === id),
        ({ role, userId }) => ({ project: name, role, userId })
      )
    );

    const rows = Arr.map(people, (person) =>
      userRowOf(
        person,
        Arr.filter(roles, ({ userId }) => userId === person.id)
      )
    );

    const digest = String(Hash.hash({ ...about, rows }));

    return digest === known
      ? SameSchema.make({})
      : UserPageSchema.make({ ...about, digest, rows });
  }),
});
