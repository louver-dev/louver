import { Forbidden } from "@louver/contracts/project/access";
import { PasswordLinkSchema } from "@louver/contracts/user/credentials";
import { ListedUserSchema } from "@louver/contracts/user/listed-user";
import { LastOwner } from "@louver/contracts/user/owner";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import {
  EmailSchema,
  EmailTaken,
  UserIdSchema,
  UserNotFound,
  UserSchema,
} from "@louver/contracts/user/user";
import type { UserId } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { jonas, lena, mira, tom } from "../kiosk.ts";

/** The token of every link for a password. */
export const linkToken = "token-of-the-link";

const { name, owner } = UserSchema.fields;
const userId = UserIdSchema;

export const peopleCalls = RpcGroup.make(
  Rpc.make("users.create", {
    error: Schema.Union([EmailTaken, Forbidden, Unauthorized]),
    payload: { email: EmailSchema, name, owner },
    success: Schema.Struct({ link: PasswordLinkSchema, user: UserSchema }),
  }),
  Rpc.make("users.createPasswordLink", {
    error: Schema.Union([Forbidden, Unauthorized, UserNotFound]),
    payload: { userId },
    success: PasswordLinkSchema,
  }),
  Rpc.make("users.current", { error: Unauthorized, success: UserSchema }),
  Rpc.make("users.list", { success: Schema.Array(ListedUserSchema) }),
  Rpc.make("users.remove", {
    error: Schema.Union([Forbidden, LastOwner, Unauthorized, UserNotFound]),
    payload: { userId },
  }),
  Rpc.make("users.removeTwoFactor", {
    error: Schema.Union([Forbidden, Unauthorized, UserNotFound]),
    payload: { userId },
  }),
  Rpc.make("users.rename", {
    error: Unauthorized,
    payload: { name },
    success: UserSchema,
  }),
  Rpc.make("users.setOwner", {
    error: Schema.Union([Forbidden, LastOwner, Unauthorized, UserNotFound]),
    payload: { owner, userId },
    success: UserSchema,
  })
);

export interface PeopleStart {
  /** Everyone before somebody else changed the users. The first list still shows it. */
  readonly before?: readonly (typeof UserSchema.Type)[];
  /** Who has not set a password yet. */
  readonly invited?: UserId;
  /** Everyone who can sign in. */
  readonly people?: readonly (typeof UserSchema.Type)[];
  /** Who is signed in. */
  readonly user?: typeof UserSchema.Type;
}

const everyone = [jonas, lena, mira, tom];

/** Everyone who can sign in. `signedIn` gives the user of a request, or fails without a session. */
export const startPeople = Effect.fnUntraced(function* (
  { before, invited, people = everyone, user = lena }: PeopleStart,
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

  const asOwner = Effect.fnUntraced(function* (cookies?: string) {
    const current = yield* signedIn(cookies);

    return current.owner ? current : yield* new Forbidden({ needs: "owner" });
  });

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

  const link = DateTime.now.pipe(
    Effect.map((now) => ({
      expiresAt: now.pipe(DateTime.add({ days: 3 }), DateTime.toDateUtc),
      token: Redacted.make(linkToken),
    }))
  );

  const handlers = peopleCalls.toLayer({
    "users.create": Effect.fnUntraced(function* (details, { headers }) {
      yield* asOwner(headers["cookie"]);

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

      return { link: yield* link, user: created };
    }),
    "users.createPasswordLink": (payload, { headers }) =>
      asOwner(headers["cookie"]).pipe(
        Effect.andThen(known(payload.userId)),
        Effect.andThen(link)
      ),
    "users.current": (_payload, { headers }) => signedIn(headers["cookie"]),
    "users.list": () =>
      Ref.getAndSet(outdated, Option.none()).pipe(
        Effect.flatMap(
          Option.match({ onNone: () => Ref.get(all), onSome: Effect.succeed })
        ),
        Effect.map(
          Arr.map((person) => ({
            ...person,
            canSignIn: canSignIn(person),
          }))
        )
      ),
    "users.remove": Effect.fnUntraced(function* (payload, { headers }) {
      yield* asOwner(headers["cookie"]);

      yield* requireOtherOwner(payload.userId);

      yield* known(payload.userId);

      yield* Ref.update(
        all,
        Arr.filter(({ id }) => id !== payload.userId)
      );
    }),
    "users.removeTwoFactor": (payload, { headers }) =>
      asOwner(headers["cookie"]).pipe(
        Effect.filterOrFail(
          ({ id }) => id !== payload.userId,
          () => new Forbidden({ needs: "owner" })
        ),
        Effect.andThen(
          change(payload.userId, Struct.assign({ twoFactorEnabled: false }))
        ),
        Effect.asVoid
      ),
    "users.rename": Effect.fnUntraced(function* (next, { headers }) {
      const { id } = yield* signedIn(headers["cookie"]);

      return yield* Effect.orDie(change(id, Struct.assign(next)));
    }),
    "users.setOwner": Effect.fnUntraced(function* (payload, { headers }) {
      yield* asOwner(headers["cookie"]);

      if (!payload.owner) {
        yield* requireOtherOwner(payload.userId);
      }

      return yield* change(
        payload.userId,
        Struct.assign({ owner: payload.owner })
      );
    }),
  });

  const setTwoFactor = (twoFactorEnabled: boolean) =>
    currentId.pipe(
      Ref.get,
      Effect.flatMap((id) => change(id, Struct.assign({ twoFactorEnabled }))),
      Effect.orDie
    );

  return {
    handlers,
    setTwoFactor,
    signedIn,
    needsCode: currentId.pipe(
      Ref.get,
      Effect.flatMap(find),
      Effect.map(Option.exists((person) => person.twoFactorEnabled))
    ),
    signInAs: ({ id }: typeof UserSchema.Type) => Ref.set(currentId, id),
  };
});
