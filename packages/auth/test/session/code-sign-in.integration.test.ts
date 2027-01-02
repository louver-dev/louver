import { assert, expect } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { Overtaking, overtake } from "@louver/db/test-overtake";
import { onSqlite } from "@louver/server/test-databases";
import { recordSteps, step } from "@louver/server/test-trace";
import { and, eq, lt } from "drizzle-orm";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";
import { withoutTable } from "#test/setup/endings.ts";
import { Owner, join, openBrowser } from "#test/setup/installation.ts";
import { outcomeOfStatus } from "#test/setup/outcome.ts";
import {
  isSignedIn,
  joinWithAuthenticator,
  needsCode,
  turnOn,
} from "#test/setup/two-factor.ts";
import { Services } from "#test/setup/user/connected-user.ts";

const latest = Redacted.make("another good password");

const internalServerError = HttpStatus.fromLiteral("InternalServerError");
const ok = HttpStatus.fromLiteral("Ok");

const startedSignIn = Effect.fnUntraced(function* (userId: string) {
  const db = yield* Database;
  const { verifications } = yield* AuthTables;
  const now = yield* DateTime.now;
  const inAnHour = now.pipe(DateTime.add({ hours: 1 }), DateTime.toDate);

  const count = yield* db.$count(
    verifications,
    and(eq(verifications.value, userId), lt(verifications.expiresAt, inAnHour))
  );

  return count > 0 ? "NeedsCode" : "NotStarted";
});

onSqlite(Services.pipe(Layer.provideMerge(Overtaking)), (it) => {
  for (const [kind, way] of [
    ["code from the app", "reset"],
    ["code from the app", "change"],
    ["backup code", "reset"],
    ["backup code", "change"],
  ] as const) {
    it.effect(
      `a ${kind} after the old password starts no session during a ${way} of the password`,
      () =>
        Effect.gen(function* () {
          const { createLink } = yield* Owner;
          const member = yield* join();
          const stranger = yield* openBrowser();
          const visitor = yield* openBrowser();
          const { email, id: userId } = member.user;

          yield* member.post("/sign-out", {});

          const { strictly, together, trace } = yield* recordSteps(
            Effect.all(
              {
                requests: Effect.succeed({
                  first: "Waiting",
                  second: "Waiting",
                }),
                sign_ins: Effect.map(startedSignIn(userId), (signIn) => ({
                  member: "NotStarted",
                  stranger: signIn,
                })),
                signed_in: Effect.all(
                  {
                    member: isSignedIn(member),
                    stranger: isSignedIn(stranger),
                  },
                  { concurrency: 1 }
                ),
              },
              { concurrency: 1 }
            )
          );

          yield* together(
            step(
              "sign_in",
              ["member", 0],
              member.signIn(email).pipe(outcomeOfStatus)
            )
          );

          const { backupCode, code, status } = yield* turnOn(member);

          yield* together(
            step("swap", ["member"], outcomeOfStatus(Effect.succeed(status)))
          );

          const link = yield* createLink(userId);

          yield* together(
            step(
              "ask_for_code",
              ["stranger", 0],
              stranger.signIn(email).pipe(outcomeOfStatus)
            )
          );

          const codes = {
            "backup code": stranger.post("/two-factor/verify-backup-code", {
              code: backupCode,
              trustDevice: true,
            }),
            "code from the app": Effect.flatMap(code, (now) =>
              stranger.post("/two-factor/verify-totp", {
                code: now,
                trustDevice: true,
              })
            ),
          };

          const steps = {
            change: step(
              "change",
              ["second", "member", 0, true],
              member.changePassword().pipe(outcomeOfStatus)
            ),
            reset: step(
              "reset",
              ["first"],
              visitor.setPassword(link, latest).pipe(outcomeOfStatus)
            ),
          };

          const [entered, changed] = yield* overtake({
            before: "transaction",
            first: step(
              "enter_code",
              ["stranger"],
              codes[kind].pipe(outcomeOfStatus)
            ),
            second: steps[way],
          });

          yield* together(Effect.succeed(entered), Effect.succeed(changed));

          yield* Effect.promise(() =>
            expect(trace).toConformTo("spec/password-resets.spock", {
              ...strictly,
              model: "any_order",
            })
          );

          const hasSession = yield* isSignedIn(stranger);

          yield* stranger.post("/sign-out", {});

          const isAsked = yield* needsCode(stranger, email, latest);

          assert.deepStrictEqual(
            [entered.outcome, changed.outcome, hasSession, isAsked],
            ["Unauthorized", "Success", false, true]
          );
        })
    );
  }

  it.effect.each(["reset", "change"] as const)(
    "a %s of the password ends the session of a code that came just before",
    (way) =>
      Effect.gen(function* () {
        const { createLink } = yield* Owner;
        const member = yield* joinWithAuthenticator;
        const stranger = yield* openBrowser();
        const visitor = yield* openBrowser();
        const { email, id: userId } = member.user;
        const link = yield* createLink(userId);

        yield* stranger.signIn(email);

        const statuses = yield* overtake({
          before: 'insert into "louver_sessions"',
          first: stranger.post("/two-factor/verify-totp", {
            code: yield* member.authenticator.code,
            trustDevice: true,
          }),
          second: {
            change: member.changePassword(),
            reset: visitor.setPassword(link, latest),
          }[way],
        });

        const hasSession = yield* isSignedIn(stranger);
        const isAsked = yield* needsCode(stranger, email, latest);

        assert.deepStrictEqual(
          [...statuses, hasSession, isAsked],
          [ok, ok, false, true]
        );
      })
  );

  it.effect.each(["backup code", "code from the app"] as const)(
    "a %s whose session is not saved works again",
    (kind) =>
      Effect.gen(function* () {
        const { authenticator, user } = yield* joinWithAuthenticator;
        const stranger = yield* openBrowser();

        const sent = {
          "backup code": {
            code: authenticator.backupCode,
            path: "/two-factor/verify-backup-code",
          },
          "code from the app": {
            code: yield* authenticator.code,
            path: "/two-factor/verify-totp",
          },
        }[kind];

        const enter = stranger.post(sent.path, { code: sent.code });

        yield* stranger.signIn(user.email);

        const unsaved = yield* enter.pipe(withoutTable("louver_sessions"));
        const saved = yield* enter;
        const isIn = yield* isSignedIn(stranger);

        assert.deepStrictEqual(
          [unsaved, saved, isIn],
          [internalServerError, ok, true]
        );
      })
  );
});
