import { assert, expect } from "@effect/vitest";
import { Overtaking, overtake } from "@louver/db/test-overtake";
import { onSqlite } from "@louver/server/test-databases";
import { recordSteps, step } from "@louver/server/test-trace";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { Services } from "#test/setup/connected-user.ts";
import {
  Owner,
  join,
  openBrowser,
  password,
} from "#test/setup/installation.ts";
import { outcomeOfStatus } from "#test/setup/outcome.ts";
import {
  codeEvents,
  isSignedIn,
  joinWithAuthenticator,
  turnOff,
  turnOn,
} from "#test/setup/two-factor.ts";

const ok = HttpStatus.fromLiteral("Ok");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");
const changed = Redacted.make("a good password of the member");
const reset = Redacted.make("a good password from a link");

const insertsSession = 'insert into "louver_sessions"';

onSqlite(Services.pipe(Layer.provideMerge(Overtaking)), (it) => {
  for (const { before, first, latest, outcomes, second, when } of [
    {
      before: insertsSession,
      first: "signIn",
      latest: reset,
      outcomes: ["Unauthorized", "Success"],
      second: "reset",
      when: "during a sign-in",
    },
    {
      before: "transaction",
      first: "change",
      latest: reset,
      outcomes: ["BadRequest", "Success"],
      second: "reset",
      when: "during a change of the password",
    },
    {
      before: "transaction",
      first: "change",
      latest: changed,
      outcomes: ["BadRequest", "Success"],
      second: "changeAgain",
      when: "during a change of the password, with another change",
    },
    {
      before: insertsSession,
      first: "turnOn",
      latest: reset,
      outcomes: ["Unauthorized", "Success"],
      second: "reset",
      when: "while a browser turns on two-factor authentication",
    },
    {
      before: insertsSession,
      first: "turnOff",
      latest: reset,
      outcomes: ["Unauthorized", "Success"],
      second: "reset",
      when: "while a browser turns off two-factor authentication",
    },
  ] as const) {
    it.effect(`only the new password counts ${when}`, () =>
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
              sign_ins: Effect.succeed({
                member: "NotStarted",
                stranger: "NotStarted",
              }),
              signed_in: Effect.all(
                { member: isSignedIn(member), stranger: isSignedIn(stranger) },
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

        const turnOnStep = step(
          "swap",
          ["member"],
          turnOn(member).pipe(
            Effect.map(({ status }) => status),
            outcomeOfStatus
          )
        );

        if (first === "turnOff") {
          yield* together(turnOnStep);
        }

        const resetLink = yield* createLink(userId);

        const change = member
          .post("/change-password", {
            currentPassword: Redacted.value(password),
            newPassword: Redacted.value(changed),
            revokeOtherSessions: true,
          })
          .pipe(outcomeOfStatus);

        const steps = {
          change: step("change", ["second", "member", 0], change),
          changeAgain: step("change", ["first", "member", 0], change),
          reset: step(
            "reset",
            ["first"],
            visitor.setPassword(resetLink, reset).pipe(outcomeOfStatus)
          ),
          signIn: step(
            "sign_in",
            ["stranger", 0],
            stranger.signIn(email).pipe(outcomeOfStatus)
          ),
          turnOff: step(
            "swap",
            ["member"],
            turnOff(member).pipe(outcomeOfStatus)
          ),
          turnOn: turnOnStep,
        };

        const [doneFirst, doneSecond] = yield* overtake({
          before,
          first: steps[first],
          second: steps[second],
        });

        assert.deepStrictEqual(
          [doneFirst.outcome, doneSecond.outcome],
          [...outcomes]
        );

        yield* together(Effect.succeed(doneFirst), Effect.succeed(doneSecond));

        yield* Effect.promise(() =>
          expect(trace).toConformTo("spec/password-resets.spock", {
            ...strictly,
            model: "any_order",
          })
        );

        yield* visitor.signIn(email, latest);

        const isAccepted = yield* isSignedIn(visitor);

        assert.isTrue(isAccepted);

        const events = yield* codeEvents(userId);

        assert.deepStrictEqual(
          events,
          first === "turnOff"
            ? [
                [userId, true],
                [userId, false],
              ]
            : []
        );
      })
    );
  }

  it.effect("a new password ends a sign-in that still needs its code", () =>
    Effect.gen(function* () {
      const { createLink } = yield* Owner;
      const { authenticator, setPassword, user } = yield* joinWithAuthenticator;
      const { email, id: userId } = user;
      const stranger = yield* openBrowser();
      const link = yield* createLink(userId);

      const statuses = yield* overtake({
        before: 'insert into "louver_verifications"',
        first: stranger.signIn(email),
        second: setPassword(link, reset),
      });

      const withCode = yield* stranger.post("/two-factor/verify-totp", {
        code: yield* authenticator.code,
      });

      assert.deepStrictEqual(
        [...statuses, withCode],
        [unauthorized, ok, unauthorized]
      );
    })
  );
});
