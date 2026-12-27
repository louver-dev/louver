import { assert, expect } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { onEachDatabase } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import { recordSteps, step } from "@louver/server/test-trace";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "../../src/auth-tables.ts";
import { Owner, invite, openBrowser } from "../setup/installation.ts";
import { SlowInstallation } from "../setup/node.ts";

const outcomes = new Map<number, string>([
  [HttpStatus.fromLiteral("Ok"), "Success"],
  [HttpStatus.fromLiteral("BadRequest"), "BadRequest"],
  [HttpStatus.fromLiteral("Unauthorized"), "Unauthorized"],
]);

const outcomeOfStatus = Effect.map(
  (status: number) => outcomes.get(status) ?? `status ${status}`
);

const passwordOf = (link: number) =>
  Redacted.make(`the password of link ${link}`);

const Services = Layer.merge(SlowInstallation, AuthTables.layer);

onEachDatabase(Services, (it) => {
  it.effect(
    "the database keeps no usable token, and none of removed users",
    () =>
      Effect.gen(function* () {
        const db = yield* Database;
        const { verifications } = yield* AuthTables;
        const { rpc: askOwner } = yield* Owner;
        const { link, user } = yield* invite();
        const { id: userId } = user;
        const token = Redacted.value(link.token);

        const identifiers = db
          .select({ identifier: verifications.identifier })
          .from(verifications)
          .where(eq(verifications.value, userId))
          .pipe(
            Effect.map((rows) => Arr.map(rows, ({ identifier }) => identifier))
          );

        const [stored = token, ...others] = yield* identifiers;

        assert.notInclude(stored, token);

        assert.deepStrictEqual(others, []);

        yield* askOwner("users.remove", { userId });

        const afterRemoval = yield* identifiers;

        assert.deepStrictEqual(afterRemoval, []);
      })
  );

  it.effect("a user can be removed while a browser uses the link", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { accounts, verifications } = yield* AuthTables;
      const { rpc: askOwner } = yield* Owner;
      const { user } = yield* invite();
      const { createdAt, id: userId } = user;

      const useLink = db.transaction(
        Effect.gen(function* () {
          yield* db
            .delete(verifications)
            .where(eq(verifications.value, userId));

          yield* Effect.sleep("100 millis");

          yield* db.insert(accounts).values({
            accountId: userId,
            id: userId,
            providerId: "credential",
            updatedAt: createdAt,
            createdAt,
            userId,
          });
        })
      );

      const removed = yield* Effect.all(
        [
          useLink,
          outcomeOf(askOwner("users.remove", { userId })).pipe(
            Effect.delay("30 millis")
          ),
        ],
        { concurrency: "unbounded" }
      );

      const accountsLeft = yield* db.$count(
        accounts,
        eq(accounts.userId, userId)
      );

      assert.strictEqual(removed[1], "Success");

      assert.strictEqual(accountsLeft, 0);
    })
  );

  it.effect("links in two browsers follow the model", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { verifications } = yield* AuthTables;
      const { rpc: askOwner } = yield* Owner;
      const { link, user } = yield* invite();
      const { email, id: userId } = user;
      const links = [link];

      const browsers = {
        laptop: yield* openBrowser(),
        phone: yield* openBrowser(),
      };

      const isSignedIn = (browser: keyof typeof browsers) =>
        browsers[browser].rpc("users.current", undefined).pipe(
          outcomeOf,
          Effect.map((outcome) => outcome === "Success")
        );

      const { strictly, together, trace } = yield* recordSteps(
        Effect.all(
          {
            signed_in: Effect.all(
              { laptop: isSignedIn("laptop"), phone: isSignedIn("phone") },
              { concurrency: 1 }
            ),
            usable: Effect.map(
              db.$count(verifications, eq(verifications.value, userId)),
              (count) => count === 1
            ),
          },
          { concurrency: 1 }
        )
      );

      const replace = step(
        "replace",
        [],
        askOwner("users.createPasswordLink", { userId }).pipe(
          Effect.tap((next) => Effect.sync(() => links.push(next))),
          outcomeOf
        )
      );

      const setPassword = (browser: keyof typeof browsers, number: number) =>
        step(
          "set_password",
          [browser, number],
          Effect.fromNullishOr(links[number - 1]).pipe(
            Effect.orDie,
            Effect.flatMap((opened) =>
              browsers[browser].setPassword(opened, passwordOf(number))
            ),
            outcomeOfStatus
          )
        );

      const signIn = (
        browser: keyof typeof browsers,
        number: number,
        known: boolean
      ) =>
        step(
          "sign_in",
          [browser, known],
          browsers[browser]
            .signIn(email, passwordOf(number))
            .pipe(outcomeOfStatus)
        );

      yield* together(signIn("laptop", 1, false));

      yield* together(setPassword("laptop", 1), setPassword("phone", 1));

      yield* together(signIn("laptop", 1, true), signIn("phone", 1, true));

      yield* together(replace);

      yield* together(replace);

      yield* together(setPassword("phone", 2));

      yield* together(setPassword("laptop", 3), setPassword("phone", 3));

      yield* together(replace, replace);

      yield* together(signIn("phone", 1, false));

      yield* together(signIn("phone", 3, true));

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/password-links.spock", {
          ...strictly,
          model: "once",
          requireActions: ["replace", "set_password", "sign_in"],
        })
      );
    })
  );
});
