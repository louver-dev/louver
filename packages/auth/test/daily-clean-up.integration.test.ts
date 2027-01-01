import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { AccessTokenIdSchema } from "@louver/contracts/user/access-token";
import { Database } from "@louver/db/database";
import { layerFromFile } from "@louver/db/test-node";
import { executeInFile, newFile } from "@louver/db/test-sqlite";
import { lte } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";

import { AuthTables } from "#auth/auth-tables.ts";
import { DailyCleanUp } from "#auth/daily-clean-up.ts";
import { Owner } from "#test/setup/installation.ts";
import { Log } from "#test/setup/log.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";

const installationIn = (filename: string) =>
  Layer.mergeAll(AuthTables.layer, InstallationWithOwner).pipe(
    Layer.provideMerge(layerFromFile(filename)),
    Layer.provideMerge(Log.layer)
  );

const Services = installationIn(":memory:");

const inHours = (hours: number) =>
  Effect.map(DateTime.now, (now) =>
    now.pipe(DateTime.add({ hours }), DateTime.toDate)
  );

const start = Effect.gen(function* () {
  const next = yield* Ref.make(Number.NaN);

  const { run } = yield* DailyCleanUp.layer({
    wakeAt: (time) => Ref.set(next, time.getTime()),
  }).pipe(Layer.build, Effect.map(Context.get(DailyCleanUp)));

  const hoursUntilNext = Effect.gen(function* () {
    const now = yield* DateTime.nowAsDate;
    const time = yield* Ref.get(next);

    return (time - now.getTime()) / 3_600_000;
  });

  return { hoursUntilNext, run };
});

const addSessions = Effect.fnUntraced(function* (
  ids: readonly string[],
  hours: number
) {
  const db = yield* Database;
  const { sessions } = yield* AuthTables;
  const { user } = yield* Owner;
  const expiresAt = yield* inHours(hours);

  yield* Effect.forEach(
    Arr.chunksOf(ids, 100),
    (some) =>
      db.insert(sessions).values(
        Arr.map(some, (id) => ({
          expiresAt,
          id,
          createdAt: expiresAt,
          token: id,
          updatedAt: expiresAt,
          userId: user.id,
        }))
      ),
    { concurrency: 1, discard: true }
  );
});

const countOver = Effect.gen(function* () {
  const db = yield* Database;
  const { sessions } = yield* AuthTables;
  const now = yield* DateTime.nowAsDate;

  return yield* db.$count(sessions, lte(sessions.expiresAt, now));
});

const addLink = Effect.fnUntraced(function* (id: string, hours: number) {
  const db = yield* Database;
  const { verifications } = yield* AuthTables;
  const expiresAt = yield* inHours(hours);

  yield* db.insert(verifications).values({
    expiresAt,
    id,
    createdAt: expiresAt,
    identifier: id,
    updatedAt: expiresAt,
    value: id,
  });
});

const addCount = Effect.fnUntraced(function* (id: string, hours: number) {
  const db = yield* Database;
  const { rateLimits } = yield* AuthTables;
  const last = yield* inHours(hours);

  yield* db
    .insert(rateLimits)
    .values({ id, count: 3, key: id, lastRequest: last.getTime() });
});

const addMail = Effect.fnUntraced(function* (
  id: string,
  hours: number,
  state: { readonly dueAt?: Date; readonly linkId?: string } = {}
) {
  const db = yield* Database;
  const { mails } = yield* AuthTables;
  const { user } = yield* Owner;

  yield* db.insert(mails).values({
    attempts: 1,
    createdAt: yield* inHours(hours),
    id,
    language: "en",
    userId: user.id,
    ...state,
  });
});

const addToken = Effect.fnUntraced(function* (
  name: string,
  end: { readonly expiresAt?: Date } = {}
) {
  const db = yield* Database;
  const { accessTokens } = yield* AuthTables;
  const { user } = yield* Owner;

  yield* db.insert(accessTokens).values({
    createdAt: yield* inHours(-9999),
    id: AccessTokenIdSchema.make(SecureRandom.uuidV7Unsafe()),
    lastCharacters: "abcd",
    name: NameSchema.make(name),
    secretHash: name,
    userId: user.id,
    ...end,
  });
});

const addAssistant = Effect.fnUntraced(function* (id: string, hours: number) {
  const db = yield* Database;
  const { oauthClients } = yield* AuthTables;

  yield* db.insert(oauthClients).values({
    id,
    clientId: id,
    redirectUris: "[]",
    updatedAt: yield* inHours(hours),
  });
});

const whatIsLeft = Effect.gen(function* () {
  const db = yield* Database;

  const {
    accessTokens,
    mails,
    oauthClients,
    rateLimits,
    sessions,
    verifications,
  } = yield* AuthTables;

  const tokens = yield* db
    .select({ name: accessTokens.name })
    .from(accessTokens);

  const rows = yield* Effect.forEach(
    [mails, oauthClients, rateLimits, sessions, verifications],
    (table) => db.select({ name: table.id }).from(table),
    { concurrency: 1 }
  );

  return Arr.map([...tokens, ...rows.flat()], ({ name }) => name);
});

it.effect("deletes what is over, and nothing that still counts", () =>
  Effect.gen(function* () {
    const dueAt = yield* inHours(1);
    const lately = yield* inHours(-719);
    const longAgo = yield* inHours(-721);

    yield* addSessions(["ended session"], -1);

    yield* addSessions(["session"], 1);

    yield* addLink("expired link", -1);

    yield* addLink("link", 1);

    yield* addCount("old count", -2);

    yield* addCount("count", -0.5);

    yield* addMail("mail refused long ago", -73);

    yield* addMail("mail refused", -71);

    yield* addMail("mail that waits", -73, { dueAt });

    yield* addMail("mail with expired link", -1, { linkId: "expired link" });

    yield* addMail("mail with link", -73, { linkId: "link" });

    yield* addToken("token that expired long ago", { expiresAt: longAgo });

    yield* addToken("token that expired", { expiresAt: lately });

    yield* addToken("token without an end");

    yield* addAssistant("assistant that nobody connected", -25);

    yield* addAssistant("assistant", -23);

    const before = yield* whatIsLeft;

    const { run } = yield* start;

    yield* run;

    yield* TestClock.adjust("1 minute");

    const after = yield* whatIsLeft;

    assert.sameMembers(Arr.difference(before, after), [
      "assistant that nobody connected",
      "ended session",
      "expired link",
      "mail refused long ago",
      "mail with expired link",
      "old count",
      "token that expired long ago",
    ]);
  }).pipe(Effect.provide(Services))
);

it.effect("cleans up once a day, also after a restart", () =>
  Effect.gen(function* () {
    const first = yield* start;
    const atOnce = yield* first.hoursUntilNext;

    yield* addSessions(["over after an hour"], 1);

    yield* first.run;

    yield* TestClock.adjust("20 hours");

    const second = yield* start;
    const later = yield* second.hoursUntilNext;

    yield* second.run;

    yield* TestClock.adjust("4 hours");

    const kept = yield* countOver;

    yield* second.run;

    const nextDay = yield* second.hoursUntilNext;

    yield* TestClock.adjust("1 minute");

    const left = yield* countOver;

    assert.deepStrictEqual([atOnce, later, nextDay], [0, 4, 24]);

    assert.deepStrictEqual([kept, left], [1, 0]);
  }).pipe(Effect.provide(Services))
);

it.effect("other work goes on while it deletes many rows", () =>
  Effect.gen(function* () {
    yield* addSessions(Arr.makeBy(250, String), -1);

    const { run } = yield* start;

    yield* run;

    const between = yield* Effect.repeat(countOver, {
      until: (count) => count < 250,
    });

    yield* TestClock.adjust("10 millis").pipe(
      Effect.andThen(countOver),
      Effect.repeat({ until: (count) => count === 0 })
    );

    assert.isAbove(between, 0);
  }).pipe(Effect.provide(Services))
);

const linesInLog = Effect.fnUntraced(function* (
  filename: string,
  statement: string
) {
  const log = yield* Log;

  yield* executeInFile(filename, statement);

  const { hoursUntilNext, run } = yield* start;

  const lines = yield* Effect.forEach(
    [1, 22, 1, 1],
    (hours) =>
      Effect.gen(function* () {
        const before = log.length;

        yield* run;

        yield* TestClock.adjust(`${hours} hours`);

        return log.length - before;
      }),
    { concurrency: 1 }
  );

  return { hours: yield* hoursUntilNext, lines };
});

it.effect.each([
  {
    name: "a table that it cannot read",
    statement: "DROP TABLE louver_rate_limits",
  },
  {
    name: "a database that takes no new rows",
    statement:
      "CREATE TRIGGER full BEFORE INSERT ON louver_verifications BEGIN SELECT RAISE(ABORT, 'full'); END",
  },
])("$name is one line a day in the log", ({ statement }) =>
  Effect.gen(function* () {
    const filename = yield* newFile;

    const { hours, lines } = yield* linesInLog(filename, statement).pipe(
      Effect.provide(installationIn(filename))
    );

    assert.deepStrictEqual(lines, [1, 0, 0, 1]);

    assert.strictEqual(hours, 23);
  }).pipe(Effect.provide(NodeServices.layer))
);
