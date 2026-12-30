import { assert, expect } from "@effect/vitest";
import { onPostgres } from "@louver/server/test-databases";
import { recordSteps, step } from "@louver/server/test-trace";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Redacted from "effect/Redacted";

import { Services } from "#test/setup/connected-user.ts";
import {
  Owner,
  invite,
  openBrowser,
  password,
} from "#test/setup/installation.ts";
import { outcomeOfStatus } from "#test/setup/outcome.ts";
import { overlap } from "#test/setup/overlap.ts";
import {
  codeEvents,
  isSignedIn,
  joinWithAuthenticator,
  turnOff,
  turnOn,
} from "#test/setup/two-factor.ts";

const changed = Redacted.make("a good password of the member");
const reset = Redacted.make("a good password from a link");

onPostgres(Services, (it) => {
  for (const { during, first, latest, second, write } of [
    {
      during: "a sign-in that stores its session",
      first: "signIn",
      latest: reset,
      second: "reset",
      write: "BEFORE INSERT ON louver_sessions",
    },
    {
      during: "a reset that saves the password",
      first: "reset",
      latest: reset,
      second: "signIn",
      write: "AFTER UPDATE ON louver_accounts",
    },
    {
      during: "a change that saves the password",
      first: "change",
      latest: changed,
      second: "signIn",
      write: "AFTER UPDATE ON louver_accounts",
    },
    {
      during: "a reset, with a change that waits for it",
      first: "reset",
      latest: reset,
      second: "change",
      write: "AFTER UPDATE ON louver_accounts",
    },
    {
      during: "a change, with another change that waits for it",
      first: "change",
      latest: changed,
      second: "changeAgain",
      write: "AFTER UPDATE ON louver_accounts",
    },
    {
      during: "a browser that turns two-factor authentication on",
      first: "turnOn",
      latest: reset,
      second: "reset",
      write: "BEFORE INSERT ON louver_sessions",
    },
    {
      during: "a browser that turns two-factor authentication off",
      first: "turnOff",
      latest: reset,
      second: "reset",
      write: "BEFORE INSERT ON louver_sessions",
    },
  ] as const) {
    it.effect(`only the new password counts after ${during}`, () =>
      Effect.gen(function* () {
        const { rpc: askOwner } = yield* Owner;
        const member = yield* invite();
        const stranger = yield* openBrowser();
        const visitor = yield* openBrowser();
        const { link, user } = member;
        const { email, id: userId } = user;

        yield* member.setPassword(link);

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

        const resetLink = yield* askOwner("users.createPasswordLink", {
          userId,
        });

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

        const overlapping = yield* overlap({
          first: steps[first],
          second: steps[second],
          write,
        });

        yield* together(overlapping.second, overlapping.first);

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
      const { rpc: askOwner } = yield* Owner;
      const { authenticator, setPassword, user } = yield* joinWithAuthenticator;
      const { email, id: userId } = user;
      const stranger = yield* openBrowser();
      const link = yield* askOwner("users.createPasswordLink", { userId });

      const { first, second } = yield* overlap({
        first: stranger.signIn(email),
        second: setPassword(link, reset),
        write: "BEFORE INSERT ON louver_verifications",
      });

      const statuses = yield* Effect.all([first, second], {
        concurrency: "unbounded",
      });

      const code = yield* authenticator.code;

      const withCode = yield* stranger.post("/two-factor/verify-totp", {
        code,
      });

      assert.deepStrictEqual(
        [...statuses, withCode],
        [
          HttpStatus.fromLiteral("Unauthorized"),
          HttpStatus.fromLiteral("Ok"),
          HttpStatus.fromLiteral("Unauthorized"),
        ]
      );
    })
  );
});
