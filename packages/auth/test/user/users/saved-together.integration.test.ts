import { assert } from "@effect/vitest";
import { Users } from "@louver/auth/users";
import { Database } from "@louver/db/database";
import { onSqlite } from "@louver/server/test-databases";
import { isDefect, outcomeOf } from "@louver/server/test-shop";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { AuthTables } from "#auth/auth-tables.ts";
import { savedAccess, withoutTable } from "#test/setup/endings.ts";
import { Owner, invite, newUser, password } from "#test/setup/installation.ts";
import { InstallationWithMails } from "#test/setup/mails/installation-with-mails.ts";
import { Installation } from "#test/setup/node.ts";

onSqlite(Installation, (it) => {
  it.effect("a first owner whose password is not saved can try again", () =>
    Effect.gen(function* () {
      const { setUp } = yield* Users;
      const owner = { ...(yield* newUser), password };

      const hasFailed = yield* setUp(owner).pipe(
        isDefect,
        withoutTable("louver_accounts")
      );

      const next = yield* outcomeOf(setUp(owner));

      assert.deepStrictEqual([hasFailed, next], [true, "Success"]);
    })
  );
});

const savedWithLinks = Effect.gen(function* () {
  const db = yield* Database;
  const { verifications } = yield* AuthTables;
  const links = yield* db.select().from(verifications);
  const access = yield* savedAccess;

  return { access, links };
});

const WithMails = InstallationWithMails.pipe(
  Layer.provideMerge(AuthTables.layer)
);

onSqlite(WithMails, (it) => {
  it.effect("an invitation whose mail is not saved leaves nothing", () =>
    Effect.gen(function* () {
      const { rpc } = yield* Owner;
      const user = { ...(yield* newUser), owner: false };
      const before = yield* savedWithLinks;
      const create = rpc("users.create", { ...user, language: "en" });

      const hasFailed = yield* create.pipe(
        isDefect,
        withoutTable("louver_mails")
      );

      const after = yield* savedWithLinks;
      const next = yield* outcomeOf(create);

      assert.deepStrictEqual([hasFailed, next], [true, "Success"]);

      assert.deepStrictEqual(after, before);
    })
  );

  it.effect("a new link whose mail is not saved keeps the old link", () =>
    Effect.gen(function* () {
      const { createLink } = yield* Owner;
      const { user } = yield* invite();
      const before = yield* savedWithLinks;

      const hasFailed = yield* createLink(user.id).pipe(
        isDefect,
        withoutTable("louver_mails")
      );

      const after = yield* savedWithLinks;

      assert.isTrue(hasFailed);

      assert.deepStrictEqual(after, before);
    })
  );
});
