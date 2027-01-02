import type { AuditRecordIdSchema } from "@louver/contracts/audit/event";
import type {
  UserDataSchema,
  UserEntriesSchema,
} from "@louver/contracts/audit/user-data";
import type { Forbidden } from "@louver/contracts/project/access";
import type { UserId, UserNotFound } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { requireOwner } from "@louver/server/access";
import { Actor } from "@louver/server/actor";
import { Audit, events } from "@louver/server/audit";
import { userEntriesReader } from "@louver/server/user-entries";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Struct from "effect/Struct";

import { AuthTables } from "#auth/auth-tables.ts";
import { AccessTokens } from "#auth/user/access-tokens.ts";
import { Assistants } from "#auth/user/assistants.ts";
import { UserWrites } from "#auth/user/writes.ts";

const userDataReader = Effect.gen(function* () {
  const db = yield* Database;
  const accessTokens = yield* AccessTokens;
  const assistants = yield* Assistants;
  const { find } = yield* UserWrites;
  const { mails, sessions, twoFactors } = yield* AuthTables;
  const { flags, members, projects } = db.tables;
  const project = Struct.pick(projects, ["id", "key", "name"]);

  const rolesOf = (userId: UserId) =>
    db
      .select({ project, role: members.role })
      .from(members)
      .innerJoin(projects, eq(projects.id, members.projectId))
      .where(eq(members.userId, userId))
      .orderBy(projects.key);

  const sessionsOf = (userId: UserId) =>
    db
      .select(Struct.pick(sessions, ["createdAt", "expiresAt"]))
      .from(sessions)
      .where(eq(sessions.userId, userId))
      .orderBy(sessions.createdAt);

  const twoFactorOf = (userId: UserId) =>
    db
      .select({
        lockedUntil: twoFactors.lockedUntil,
        wrongCodes: twoFactors.failedVerificationCount,
      })
      .from(twoFactors)
      .where(eq(twoFactors.userId, userId))
      .pipe(
        Effect.map(
          Fn.flow(
            Arr.head,
            Option.map(({ lockedUntil, wrongCodes }) => ({
              wrongCodes,
              lockedUntil: Option.fromNullOr(lockedUntil),
            }))
          )
        )
      );

  const flagsOf = (userId: UserId) =>
    db
      .select({ key: flags.key, name: flags.name, project })
      .from(flags)
      .innerJoin(projects, eq(projects.id, flags.projectId))
      .where(eq(flags.maintainerId, userId))
      .orderBy(projects.key, flags.key);

  const mailsOf = (userId: UserId) =>
    db
      .select(Struct.pick(mails, ["createdAt", "language", "linkId"]))
      .from(mails)
      .where(eq(mails.userId, userId))
      .orderBy(mails.createdAt)
      .pipe(
        Effect.map(
          Arr.map(({ createdAt, language, linkId }) => ({
            createdAt,
            language,
            kind:
              linkId === null
                ? ("passwordChanged" as const)
                : ("passwordLink" as const),
          }))
        )
      );

  return (userId: UserId) =>
    Effect.all(
      {
        account: find(userId),
        accessTokens: accessTokens.list(userId),
        assistants: assistants.list(userId),
        maintainedFlags: flagsOf(userId),
        roles: rolesOf(userId),
        sessions: sessionsOf(userId),
        twoFactor: twoFactorOf(userId),
        waitingMails: mailsOf(userId),
      },
      { concurrency: 1 }
    );
});

const isOwn = (userId: UserId) =>
  Effect.map(Actor, (actor) => actor === userId);

/** Gives users what Louver has about them. Everybody can ask for their own data, and an owner for the data of everybody. */
export class UserData extends Context.Service<
  UserData,
  {
    /** Everything but the audit log. If an owner asks for the data of somebody else, the audit log says so. */
    readonly load: (
      userId: UserId
    ) => Effect.Effect<typeof UserDataSchema.Type, Forbidden | UserNotFound>;
    /** Some entries of the audit log by the user or about them, the oldest first. For the next ones, pass `next` as `after`. */
    readonly entries: (about: {
      readonly after?: typeof AuditRecordIdSchema.Type;
      readonly userId: UserId;
    }) => Effect.Effect<
      typeof UserEntriesSchema.Type,
      Forbidden | UserNotFound
    >;
  }
>()("@louver/auth/user-data/user-data/UserData") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const read = yield* userDataReader;
      const readEntries = yield* userEntriesReader;
      const { find, write } = yield* UserWrites;

      return UserData.of({
        entries: Effect.fn("UserData.entries")(function* (about) {
          if (!(yield* isOwn(about.userId))) {
            yield* requireOwner;
          }

          return yield* db.snapshot(
            Effect.andThen(find(about.userId), readEntries(about))
          );
        }),

        load: Effect.fn("UserData.load")(function* (userId) {
          if (yield* isOwn(userId)) {
            return yield* db.snapshot(read(userId));
          }

          return yield* write(
            Effect.tap(read(userId), () =>
              audit.record(events["user.dataRequested"].make({ userId }))
            )
          );
        }),
      });
    })
  ).pipe(
    Layer.provide([AccessTokens.layer, Assistants.layer, UserWrites.layer]),
    Layer.provide(AuthTables.layer)
  );
}
