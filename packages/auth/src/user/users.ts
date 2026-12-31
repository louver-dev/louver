import type { Forbidden } from "@louver/contracts/project/access";
import type { Name } from "@louver/contracts/text";
import type {
  PasswordLinkSchema,
  PasswordSchema,
} from "@louver/contracts/user/credentials";
import type { LanguageSchema } from "@louver/contracts/user/language";
import type { ListedUserSchema } from "@louver/contracts/user/listed-user";
import type { LastOwner } from "@louver/contracts/user/owner";
import { AlreadySetUp } from "@louver/contracts/user/setup";
import type {
  EmailSchema,
  UserId,
  UserSchema,
} from "@louver/contracts/user/user";
import {
  EmailTaken,
  UserIdSchema,
  UserNotFound,
} from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { currentRoles } from "@louver/server/access";
import type { ProjectRoles } from "@louver/server/access";
import { Audit, events } from "@louver/server/audit";
import type { HoldUser } from "@louver/server/members";
import { Members } from "@louver/server/members";
import { and, eq, sql } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Struct from "effect/Struct";

import { AuthTables } from "#auth/auth-tables.ts";
import { Mails } from "#auth/mails/mails.ts";
import { PasswordLinks } from "#auth/password-links.ts";

import { passwords } from "./passwords.ts";
import { UserWrites, userColumns } from "./writes.ts";

type User = typeof UserSchema.Type;

interface NewUser {
  readonly email: typeof EmailSchema.Type;
  readonly name: Name;
}

const firstOwnerId = UserIdSchema.make("first-owner");

/** Manages the users who can sign in. All signed-in users can list the users and change their own name. All other changes need an owner. */
export class Users extends Context.Service<
  Users,
  {
    readonly isSetUp: Effect.Effect<boolean>;
    /** Creates the first owner. It works once for each installation and checks no code or session, so do not call it directly from a request. Use `Setup.run` there. */
    readonly setUp: (
      owner: NewUser & { readonly password: typeof PasswordSchema.Type }
    ) => Effect.Effect<User, AlreadySetUp>;
    /** All users, oldest first. Only an owner sees who has two-factor authentication. */
    readonly list: Effect.Effect<readonly (typeof ListedUserSchema.Type)[]>;
    /** The current role of the user in each project. An owner can do everything. */
    readonly rolesOf: (
      userId: UserId
    ) => Effect.Effect<"everything" | ProjectRoles>;
    readonly hold: (typeof HoldUser)["Service"];
    readonly rename: (
      userId: UserId,
      name: Name
    ) => Effect.Effect<User, UserNotFound>;
    /** Creates a user, and a link with which they set a password. Louver sends the link to them in this language. If `isMailed` is `false`, it sends no mails, so give them the link yourself. */
    readonly create: (
      user: NewUser &
        Pick<User, "owner"> & { readonly language: typeof LanguageSchema.Type }
    ) => Effect.Effect<
      {
        readonly isMailed: boolean;
        readonly link: typeof PasswordLinkSchema.Type;
        readonly user: User;
      },
      EmailTaken | Forbidden
    >;
    /** Creates a link to set a new password, and sends it like `create`. The old password works until the user opens the link and sets a new one. Then all sessions of the user end, and Louver deletes their access tokens. */
    readonly createPasswordLink: (options: {
      readonly language: typeof LanguageSchema.Type;
      readonly userId: UserId;
    }) => Effect.Effect<
      {
        readonly isMailed: boolean;
        readonly link: typeof PasswordLinkSchema.Type;
      },
      Forbidden | UserNotFound
    >;
    readonly setOwner: (
      user: Pick<User, "owner"> & { readonly userId: UserId }
    ) => Effect.Effect<User, Forbidden | LastOwner | UserNotFound>;
    /** Deletes the user, ends all their sessions, and removes them from all projects. */
    readonly remove: (
      userId: UserId
    ) => Effect.Effect<void, Forbidden | LastOwner | UserNotFound>;
  }
>()("@louver/auth/user/users") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const links = yield* PasswordLinks;
      const mails = yield* Mails;
      const members = yield* Members;
      const { accounts, users } = yield* AuthTables;
      const { hash } = yield* passwords;
      const { uuidV7 } = yield* SecureRandom.SecureRandom;

      const { canSignIn, change, find, isSetUp, requireOtherOwner, write } =
        yield* UserWrites;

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

      return Users.of({
        isSetUp,

        setUp: Effect.fn("Users.setUp")(
          function* ({ email, name, password }) {
            if (yield* isSetUp) {
              return yield* new AlreadySetUp();
            }

            const hashed = yield* hash(password);

            return yield* db.transaction(
              Effect.gen(function* () {
                const user = yield* insertUser({
                  email,
                  name,
                  id: firstOwnerId,
                  owner: true,
                  twoFactorEnabled: false,
                });

                const { createdAt, id: userId } = user;

                yield* db
                  .insert(accounts)
                  .values({
                    accountId: userId,
                    id: yield* uuidV7(),
                    password: hashed,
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

        list: Effect.gen(function* () {
          const roles = yield* currentRoles;

          const all = yield* db
            .select({ ...userColumns({ users }), canSignIn })
            .from(users)
            .orderBy(users.createdAt, users.id);

          return roles === "everything"
            ? all
            : Arr.map(all, Struct.omit(["twoFactorEnabled"]));
        }).pipe(Effect.orDie, Effect.withSpan("Users.list")),

        rolesOf: Effect.fnUntraced(function* (userId) {
          const owners = yield* db
            .$count(users, and(users.owner, eq(users.id, userId)))
            .pipe(Effect.orDie);

          return owners > 0 ? "everything" : yield* members.rolesOf(userId);
        }),

        hold: Effect.fn("Users.hold")(function* (userId) {
          const held = yield* db
            .update(users)
            .set({ owner: sql`${users.owner}` })
            .where(eq(users.id, userId))
            .returning({ id: users.id })
            .pipe(Effect.orDie);

          return yield* held.length > 0
            ? Effect.void
            : new UserNotFound({ userId });
        }),

        rename: Effect.fn("Users.rename")((userId, name) =>
          db.transaction(
            Effect.tap(change(userId, { name }), () =>
              audit.record(events["user.renamed"].make({ userId }))
            )
          )
        ),

        create: Effect.fn("Users.create")(({ language, ...user }) =>
          write(
            Effect.gen(function* () {
              const uuid = yield* uuidV7();

              const id = UserIdSchema.make(uuid);

              const created = yield* insertUser({
                ...user,
                id,
                twoFactorEnabled: false,
              });

              const link = yield* links.replace(id);

              yield* mails.add({ language, linkId: link.id, userId: id });

              return { user: created, isMailed: mails.isOn, link };
            })
          ).pipe(Effect.catchTag("UniqueViolation", () => new EmailTaken()))
        ),

        createPasswordLink: Effect.fn("Users.createPasswordLink")(
          ({ language, userId }) =>
            write(
              Effect.gen(function* () {
                yield* find(userId);

                yield* audit.record(
                  events["user.passwordLinkCreated"].make({ userId })
                );

                const link = yield* links.replace(userId);

                yield* mails.add({ linkId: link.id, language, userId });

                return { isMailed: mails.isOn, link };
              })
            )
        ),

        setOwner: Effect.fn("Users.setOwner")(({ owner, userId }) =>
          write(
            Effect.gen(function* () {
              if (!owner) {
                yield* requireOtherOwner(userId);
              }

              const user = yield* change(userId, { owner });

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

              yield* audit.record(events["user.removed"].make({ userId }));

              const removed = yield* db
                .delete(users)
                .where(eq(users.id, userId))
                .returning({ id: users.id });

              if (removed.length === 0) {
                return yield* new UserNotFound({ userId });
              }

              yield* links.revoke(userId);

              return yield* members.removeUser(userId);
            })
          )
        ),
      });
    })
  ).pipe(
    Layer.provide([Members.layer, PasswordLinks.layer, UserWrites.layer]),
    Layer.provide([AuthTables.layer, SecureRandom.layerWebCrypto])
  );
}
