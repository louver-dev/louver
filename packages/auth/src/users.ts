import type { Forbidden } from "@louver/contracts/access";
import type {
  PasswordLinkSchema,
  PasswordSchema,
} from "@louver/contracts/credentials";
import { AlreadySetUp, LastOwner } from "@louver/contracts/owner";
import type { Name } from "@louver/contracts/text";
import type { EmailSchema, UserId, UserSchema } from "@louver/contracts/user";
import { EmailTaken, UserIdSchema, UserNotFound } from "@louver/contracts/user";
import { Database } from "@louver/db/database";
import { requireOwner } from "@louver/server/access";
import { Audit, events } from "@louver/server/audit";
import { Members } from "@louver/server/members";
import { hashPassword } from "better-auth/crypto";
import { eq, getColumns } from "drizzle-orm";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import { Context, DateTime, Effect, Layer, Redacted, Struct } from "effect";
import { SecureRandom, layerWebCrypto } from "effect/crypto/SecureRandom";

import { AuthTables } from "#auth/auth-tables.ts";
import { PasswordLinks } from "#auth/password-links.ts";

type User = typeof UserSchema.Type;

interface NewUser {
  readonly email: typeof EmailSchema.Type;
  readonly name: Name;
}

const firstOwnerId = UserIdSchema.make("first-owner");

/** Who may sign in. Only owners change this list, and everybody who is signed in can read it to choose members. */
export class Users extends Context.Service<
  Users,
  {
    readonly isSetUp: Effect.Effect<boolean>;
    /** Creates the first owner. Whoever calls it first on a new installation owns it. */
    readonly setUp: (
      owner: NewUser & { readonly password: typeof PasswordSchema.Type }
    ) => Effect.Effect<User, AlreadySetUp>;
    /** The first user comes first. */
    readonly list: Effect.Effect<readonly User[]>;
    /** The link lets the new user set a password. Louver sends no mails, so the owner passes it on. */
    readonly create: (
      user: NewUser & Pick<User, "owner">
    ) => Effect.Effect<
      { readonly link: typeof PasswordLinkSchema.Type; readonly user: User },
      EmailTaken | Forbidden
    >;
    /** The old password works until somebody uses the link. */
    readonly createPasswordLink: (
      userId: UserId
    ) => Effect.Effect<
      typeof PasswordLinkSchema.Type,
      Forbidden | UserNotFound
    >;
    readonly setOwner: (
      user: Pick<User, "owner"> & { readonly userId: UserId }
    ) => Effect.Effect<User, Forbidden | LastOwner | UserNotFound>;
    /** Signs the user out everywhere and takes the user out of every project. */
    readonly remove: (
      userId: UserId
    ) => Effect.Effect<void, Forbidden | LastOwner | UserNotFound>;
  }
>()("@louver/auth/users") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const links = yield* PasswordLinks;
      const members = yield* Members;
      const { accounts, users } = yield* AuthTables;
      const { uuidV7 } = yield* SecureRandom;

      const columns = Struct.pick(getColumns(users), [
        "createdAt",
        "email",
        "id",
        "name",
        "owner",
      ]);

      const isSetUp = db
        .select({ id: users.id })
        .from(users)
        .limit(1)
        .pipe(
          Effect.map((rows) => rows.length > 0),
          Effect.orDie
        );

      const insertUser = Effect.fnUntraced(function* (
        user: Omit<User, "createdAt">
      ) {
        const createdAt = yield* DateTime.nowAsDate;

        yield* db.expectUnique(
          db.insert(users).values({
            ...user,
            createdAt,
            emailVerified: false,
            updatedAt: createdAt,
          })
        );
        yield* audit.record(events["user.created"].make({ userId: user.id }));

        return { ...user, createdAt };
      });

      const write = <A, E, R>(
        body: Effect.Effect<A, E | EffectDrizzleQueryError, R>
      ) =>
        db
          .transaction(Effect.andThen(requireOwner, body))
          .pipe(Effect.catchTag("EffectDrizzleQueryError", Effect.die));

      const requireOtherOwner = Effect.fnUntraced(function* (userId: UserId) {
        const owners = yield* db
          .update(users)
          .set({ owner: true })
          .where(eq(users.owner, true))
          .returning({ id: users.id });

        return yield* owners.some(({ id }) => id !== userId)
          ? Effect.void
          : new LastOwner();
      });

      return Users.of({
        isSetUp,

        setUp: Effect.fn("Users.setUp")(
          function* ({ email, name, password }) {
            if (yield* isSetUp) {
              return yield* new AlreadySetUp();
            }

            const hash = yield* Effect.promise(() =>
              hashPassword(Redacted.value(password))
            );

            return yield* db.transaction(
              Effect.gen(function* () {
                const user = yield* insertUser({
                  email,
                  name,
                  id: firstOwnerId,
                  owner: true,
                });

                const { createdAt, id: userId } = user;

                yield* db
                  .insert(accounts)
                  .values({
                    accountId: userId,
                    id: yield* uuidV7(),
                    password: hash,
                    providerId: "credential",
                    updatedAt: createdAt,
                    createdAt,
                    userId,
                  })
                  .pipe(Effect.orDie);

                return user;
              })
            );
          },
          Effect.catchTag("UniqueViolation", () => new AlreadySetUp())
        ),

        list: db
          .select(columns)
          .from(users)
          .orderBy(users.createdAt, users.id)
          .pipe(Effect.orDie, Effect.withSpan("Users.list")),

        create: Effect.fn("Users.create")((user) =>
          write(
            Effect.gen(function* () {
              const id = UserIdSchema.make(yield* uuidV7());
              const created = yield* insertUser({ ...user, id });

              return { link: yield* links.replace(id), user: created };
            })
          ).pipe(Effect.catchTag("UniqueViolation", () => new EmailTaken()))
        ),

        createPasswordLink: Effect.fn("Users.createPasswordLink")((userId) =>
          write(
            Effect.gen(function* () {
              const [user] = yield* db
                .select({ id: users.id })
                .from(users)
                .where(eq(users.id, userId));

              if (user === undefined) {
                return yield* new UserNotFound({ userId });
              }

              yield* audit.record(
                events["user.passwordLinkCreated"].make({ userId })
              );

              return yield* links.replace(userId);
            })
          )
        ),

        setOwner: Effect.fn("Users.setOwner")(({ owner, userId }) =>
          write(
            Effect.gen(function* () {
              if (!owner) {
                yield* requireOtherOwner(userId);
              }

              const [user] = yield* db
                .update(users)
                .set({ owner, updatedAt: yield* DateTime.nowAsDate })
                .where(eq(users.id, userId))
                .returning(columns);

              if (user === undefined) {
                return yield* new UserNotFound({ userId });
              }

              yield* audit.record(
                events["user.ownerSet"].make({ owner, userId })
              );

              return user;
            })
          )
        ),

        remove: Effect.fn("Users.remove")((userId) =>
          write(
            Effect.gen(function* () {
              yield* requireOtherOwner(userId);

              const removed = yield* db
                .delete(users)
                .where(eq(users.id, userId))
                .returning({ id: users.id });

              if (removed.length === 0) {
                return yield* new UserNotFound({ userId });
              }

              yield* links.revoke(userId);
              yield* members.removeUser(userId);

              return yield* audit.record(
                events["user.removed"].make({ userId })
              );
            })
          )
        ),
      });
    })
  ).pipe(
    Layer.provide([Members.layer, PasswordLinks.layer]),
    Layer.provide([AuthTables.layer, layerWebCrypto])
  );
}
