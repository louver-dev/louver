import { assert, expect } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { onEachDatabase } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import { recordSteps, step } from "@louver/server/test-trace";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";
import { PasswordLinks } from "#auth/password-links.ts";
import { Owner, invite, openBrowser } from "#test/setup/installation.ts";
import { SlowInstallation } from "#test/setup/node.ts";
import { outcomeOfStatus } from "#test/setup/outcome.ts";

const passwordOf = (link: number) =>
  Redacted.make(`the password of link ${link}`);

const Services = PasswordLinks.layer.pipe(
  Layer.provideMerge(Layer.merge(SlowInstallation, AuthTables.layer))
);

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

  it.effect("a link works for an hour, and one from an owner for 3 days", () =>
    Effect.gen(function* () {
      const { add, replace } = yield* PasswordLinks;
      const { user } = yield* invite();
      const { id: userId } = user;
      const now = yield* DateTime.now;

      const links = yield* Effect.all([add(userId), replace(userId)], {
        concurrency: 1,
      });

      const hours = Arr.map(links, ({ expiresAt }) =>
        DateTime.distance(now, DateTime.fromDateUnsafe(expiresAt)).pipe(
          Duration.toHours,
          Math.floor
        )
      );

      assert.deepStrictEqual(hours, [1, 72]);
    })
  );

  it.effect("links in two browsers follow the model", () =>
    Effect.gen(function* () {
      const { add: addLink } = yield* PasswordLinks;
      const { createLink } = yield* Owner;
      const { link, user } = yield* invite();
      const { email, id: userId } = user;
      const links = [link];
      const keep = (next: typeof link) => Effect.sync(() => links.push(next));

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
          { laptop: isSignedIn("laptop"), phone: isSignedIn("phone") },
          { concurrency: 1 }
        ).pipe(Effect.map((signedIn) => ({ signed_in: signedIn })))
      );

      const create = (
        action: "add" | "replace",
        created: ReturnType<typeof createLink>
      ) => step(action, [], created.pipe(Effect.tap(keep), outcomeOf));

      const add = create("add", addLink(userId));
      const replace = create("replace", createLink(userId));

      const setPassword = (browser: keyof typeof browsers, number: number) =>
        step(
          "set_password",
          [browser, number],
          Effect.suspend(() => Effect.fromNullishOr(links[number - 1])).pipe(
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

      yield* Effect.forEach(
        [
          [signIn("laptop", 1, false)],
          [setPassword("laptop", 1), setPassword("phone", 1)],
          [signIn("laptop", 1, true), signIn("phone", 1, true)],
          [replace],
          [add],
          [setPassword("laptop", 2), setPassword("phone", 3)],
          [add],
          [replace],
          [setPassword("phone", 4)],
          [setPassword("laptop", 5)],
          [signIn("phone", 1, false)],
          [signIn("phone", 5, true)],
        ],
        (steps) => together(...steps),
        { concurrency: 1 }
      );

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/password-links.spock", {
          ...strictly,
          model: "once",
          requireActions: ["add", "replace", "set_password", "sign_in"],
        })
      );
    })
  );
});
