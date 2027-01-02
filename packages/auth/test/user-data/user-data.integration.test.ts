import { assert } from "@effect/vitest";
import { AuditRecordIdSchema } from "@louver/contracts/audit/event";
import {
  UserDataSchema,
  UserEntrySchema,
} from "@louver/contracts/audit/user-data";
import { Database } from "@louver/db/database";
import { onSqlite } from "@louver/server/test-databases";
import { checkout, named, outcomeOf } from "@louver/server/test-shop";
import { eq, sql } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { AuthTables } from "#auth/auth-tables.ts";
import { Owner, join } from "#test/setup/installation.ts";
import { busyUser } from "#test/setup/user/busy-user.ts";
import { Services } from "#test/setup/user/connected-user.ts";
import { inFile, notInFile, secret } from "#test/setup/user/user-columns.ts";

const FileSchema = Schema.Struct({
  ...UserDataSchema.fields,
  entries: Schema.Array(UserEntrySchema),
}).pipe(Schema.toCodecJson, (schema) => Schema.fromJsonString(schema));

const downloaded = Effect.gen(function* () {
  const db = yield* Database;
  const { mails, twoFactors } = yield* AuthTables;
  const other = yield* busyUser;
  const person = yield* busyUser;
  const { id: userId, projectId } = person;

  yield* person.rpc("members.add", {
    projectId,
    role: "viewer",
    userId: other.id,
  });

  const createdAt = yield* DateTime.nowAsDate;

  yield* db.insert(mails).values(
    Arr.map([userId, other.id], (id) => ({
      createdAt,
      id,
      attempts: 1,
      language: "de" as const,
      userId: id,
    }))
  );

  yield* db
    .update(twoFactors)
    .set({ failedVerificationCount: 10, lockedUntil: createdAt })
    .where(eq(twoFactors.userId, userId));

  const data = yield* person.rpc("userData.load", { userId });
  const { entries } = yield* person.rpc("userData.entries", { userId });
  const file = yield* Schema.encodeEffect(FileSchema)({ ...data, entries });

  return { createdAt, data, entries, file, other, person };
});

const namesIn = (tables: Readonly<Record<string, string>>) =>
  Arr.flatMap(Rec.toEntries(tables), ([table, columns]) =>
    Arr.map(Str.split(columns, " "), (column) => ({ column, table }))
  );

onSqlite(Services, (it) => {
  it.effect("a user gets everything about themselves, and no other names", () =>
    Effect.gen(function* () {
      const { user: owner } = yield* Owner;

      const { createdAt, data, entries, file, other, person } =
        yield* downloaded;

      const { accessTokens, assistants, maintainedFlags, roles, sessions } =
        data;

      assert.deepStrictEqual(
        {
          assistants: assistants.length,
          email: data.account.email,
          flags: Arr.map(maintainedFlags, ({ key }) => key),
          mails: Arr.map(data.waitingMails, ({ kind }) => kind),
          roles: Arr.map(roles, ({ role }) => role),
          sessions: sessions.length,
          tokens: Arr.map(accessTokens, ({ name }) => name),
          twoFactor: data.twoFactor,
        },
        {
          assistants: 1,
          email: person.email,
          flags: [checkout.key],
          mails: ["passwordChanged"],
          roles: ["admin"],
          sessions: 1,
          tokens: [named("deploy").name],
          twoFactor: Option.some({
            lockedUntil: Option.some(createdAt),
            wrongCodes: 10,
          }),
        }
      );

      const [created] = entries;

      assert.deepStrictEqual(
        [created?.event, created?.by, created?.about],
        ["user.created", Option.some("anotherUser"), Option.some("thisUser")]
      );

      const shared = Arr.last(entries).pipe(
        Option.map(({ about, by, event }) => [event, by, about])
      );

      assert.deepStrictEqual(
        shared,
        Option.some([
          "member.set",
          Option.some("thisUser"),
          Option.some("anotherUser"),
        ])
      );

      assert.deepStrictEqual(
        Arr.dedupe(Arr.flatMap(entries, ({ name }) => Option.toArray(name))),
        [person.oldName, person.name]
      );

      assert.deepStrictEqual(
        Arr.filter(
          Arr.flatMap([owner, other], ({ email, id, name }) => [
            email,
            id,
            name,
          ]),
          (text) => Str.includes(text)(file)
        ),
        []
      );
    })
  );

  it.effect("the file has no secret, and every column has its place", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { file } = yield* downloaded;

      const columns = yield* db
        .select({
          column: sql<string>`columns.name`,
          table: sql<string>`tables.name`,
        })
        .from(
          sql`sqlite_schema as tables, pragma_table_info(tables.name) as columns`
        )
        .where(eq(sql`tables.type`, "table"));

      const secrets = yield* Effect.forEach(
        namesIn(secret),
        ({ column, table }) =>
          db
            .select({ value: sql<string>`${sql.identifier(column)}` })
            .from(sql`${sql.identifier(table)}`)
            .where(sql`${sql.identifier(column)} is not null`),
        { concurrency: 1 }
      );

      const values = Arr.map(Arr.flatten(secrets), ({ value }) => value);

      assert.isAbove(values.length, 8);

      assert.deepStrictEqual(
        Arr.filter(values, (value) => Str.includes(value)(file)),
        []
      );

      assert.sameDeepMembers(
        Arr.flatMap([inFile, notInFile, secret], (tables) => namesIn(tables)),
        columns
      );
    })
  );

  it.effect(
    "only an owner gets the data of somebody else, and the log says so",
    () =>
      Effect.gen(function* () {
        const { rpc: askOwner } = yield* Owner;
        const { rpc, user } = yield* join();
        const { user: other } = yield* join();
        const ofOther = { userId: other.id };

        const outcomes = yield* Effect.all(
          [
            outcomeOf(rpc("userData.load", ofOther)),
            outcomeOf(rpc("userData.entries", ofOther)),
            outcomeOf(rpc("userData.load", { userId: user.id })),
          ],
          { concurrency: 1 }
        );

        const { account } = yield* askOwner("userData.load", ofOther);
        const { entries } = yield* askOwner("userData.entries", ofOther);

        yield* askOwner("users.remove", ofOther);

        const gone = yield* Effect.all(
          [
            outcomeOf(askOwner("userData.load", ofOther)),
            outcomeOf(askOwner("userData.entries", ofOther)),
          ],
          { concurrency: 1 }
        );

        const own = yield* rpc("userData.entries", { userId: user.id });

        assert.deepStrictEqual(
          [...outcomes, ...gone],
          ["Forbidden", "Forbidden", "Success", "UserNotFound", "UserNotFound"]
        );

        assert.strictEqual(account.email, other.email);

        assert.deepStrictEqual(
          Arr.map(Arr.takeRight(entries, 1), ({ about, by, event }) => ({
            about,
            by,
            event,
          })),
          [
            {
              about: Option.some("thisUser"),
              by: Option.some("anotherUser"),
              event: "user.dataRequested",
            },
          ]
        );

        assert.notInclude(
          Arr.map(own.entries, ({ event }) => event),
          "user.dataRequested"
        );
      })
  );

  it.effect("a long log comes in parts", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { auditEvents } = db.tables;
      const { rpc, user } = yield* join();
      const { id: userId } = user;

      const createdAt = yield* DateTime.nowAsDate;
      const before = yield* rpc("userData.entries", { userId });

      yield* db.insert(auditEvents).values(
        Arr.makeBy(1000, () => ({
          createdAt,
          actorId: userId,
          event: { _tag: "mailBrand.saved" as const },
          id: AuditRecordIdSchema.make(SecureRandom.uuidV7Unsafe()),
          subject: "mail" as const,
        }))
      );

      const first = yield* rpc("userData.entries", { userId });
      const after = yield* Effect.fromOption(first.next);
      const second = yield* rpc("userData.entries", { after, userId });

      assert.lengthOf(first.entries, 1000);

      assert.lengthOf(second.entries, before.entries.length);

      assert.isTrue(Option.isNone(second.next));
    })
  );
});
