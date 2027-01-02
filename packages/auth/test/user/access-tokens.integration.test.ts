import { assert } from "@effect/vitest";
import { Authentication } from "@louver/auth/authentication";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { Database } from "@louver/db/database";
import { Audit } from "@louver/server/audit";
import { Secrets } from "@louver/server/secrets";
import { onSqlite } from "@louver/server/test-databases";
import { isDefect, outcomeOf } from "@louver/server/test-shop";
import { and, eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Headers from "effect/http/Headers";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { AuthTables } from "#auth/auth-tables.ts";
import { AccessTokens } from "#auth/user/access-tokens.ts";
import { Owner, invite, join } from "#test/setup/installation.ts";
import {
  Services,
  authenticateWith,
  outcomeWith,
  tokensOf,
} from "#test/setup/user/connected-user.ts";

const newToken = {
  expiresAt: Option.none(),
  limits: noLimits,
  name: NameSchema.make("laptop"),
};

const readOnly = { projects: "all", readOnly: true } as const;

onSqlite(Services, (it) => {
  it.effect("a token acts as its user until the user deletes it", () =>
    Effect.gen(function* () {
      const { rpc, user } = yield* join();
      const { secret, token } = yield* rpc("accessTokens.create", newToken);
      const other = yield* rpc("accessTokens.create", newToken);

      const actor = yield* authenticateWith(secret);
      const beforeDeletion = yield* tokensOf(rpc);

      assert.deepStrictEqual(actor, user);

      assert.isTrue(Str.endsWith(Redacted.value(secret), token.lastCharacters));

      assert.deepStrictEqual(
        beforeDeletion,
        Arr.map([token, other.token], (each) => ({
          ...each,
          label: `laptop (…${each.lastCharacters})`,
        }))
      );

      yield* rpc("accessTokens.delete", { accessTokenId: token.id });

      const deletedOutcome = yield* outcomeWith(secret);
      const actorOfOther = yield* authenticateWith(other.secret);
      const afterDeletion = yield* tokensOf(rpc);

      assert.strictEqual(deletedOutcome, "Unauthorized");

      assert.deepStrictEqual(actorOfOther, user);

      assert.deepStrictEqual(afterDeletion, [
        { ...other.token, label: "laptop" },
      ]);
    })
  );

  it.effect("nobody sees or changes the token of another user", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { rpc, user } = yield* join();
      const { secret, token } = yield* rpc("accessTokens.create", newToken);

      const seenByOwner = yield* tokensOf(askOwner);

      const deletionByOwner = yield* outcomeOf(
        askOwner("accessTokens.delete", { accessTokenId: token.id })
      );

      const limitByOwner = yield* outcomeOf(
        askOwner("accessTokens.limit", {
          accessTokenId: token.id,
          limits: readOnly,
        })
      );

      const actor = yield* authenticateWith(secret);
      const unchanged = yield* tokensOf(rpc);

      assert.deepStrictEqual(seenByOwner, []);

      assert.strictEqual(deletionByOwner, "AccessTokenNotFound");

      assert.strictEqual(limitByOwner, "AccessTokenNotFound");

      assert.deepStrictEqual(unchanged, [{ ...token, label: "laptop" }]);

      assert.deepStrictEqual(actor, user);
    })
  );

  it.effect("the database keeps no usable secret", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { accessTokens } = yield* AuthTables;
      const { create } = yield* AccessTokens;
      const { hash } = yield* Secrets;
      const { user } = yield* invite();
      const { secret, token } = yield* create(user.id, newToken);
      const plain = Redacted.value(secret);
      const random = Str.slice(plain, "louver_token_".length);

      const rows = yield* db
        .select()
        .from(accessTokens)
        .where(eq(accessTokens.id, token.id));

      const stored = Fn.pipe(
        rows,
        Arr.flatMap((row) => Record.values(row)),
        Arr.map(String)
      );

      const hashed = yield* hash(plain);

      assert.include(stored, hashed);

      assert.deepStrictEqual(
        Arr.filter(stored, (value) => Str.includes(value, random)),
        []
      );
    }).pipe(Effect.provide(Secrets.layer))
  );

  it.effect("the tokens of a removed user are gone", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { accessTokens } = yield* AuthTables;
      const { create } = yield* AccessTokens;
      const { rpc: askOwner } = yield* Owner;
      const { user } = yield* invite();
      const { id: userId } = user;
      const { secret } = yield* create(userId, newToken);

      yield* askOwner("users.remove", { userId });

      const outcomeAfterRemoval = yield* outcomeWith(secret);

      const tokensLeft = yield* db.$count(
        accessTokens,
        eq(accessTokens.userId, userId)
      );

      const creation = yield* outcomeOf(create(userId, newToken));

      assert.strictEqual(outcomeAfterRemoval, "Unauthorized");

      assert.strictEqual(tokensLeft, 0);

      assert.strictEqual(creation, "UserNotFound");
    })
  );

  it.effect("only a bearer header with the whole secret is accepted", () =>
    Effect.gen(function* () {
      const { create } = yield* AccessTokens;
      const { authenticate } = yield* Authentication;
      const { user } = yield* invite();
      const created = yield* create(user.id, newToken);
      const secret = Redacted.value(created.secret);

      const outcomes = yield* Effect.forEach(
        [
          `Bearer ${secret}`,
          `bearer ${secret}`,
          secret,
          `Basic ${secret}`,
          `Bearer${secret}`,
          `Bearer ${secret} ${secret}`,
          `Bearer ${Str.slice(secret, 0, -1)}`,
        ],
        (authorization) =>
          outcomeOf(authenticate(Headers.fromInput({ authorization }))),
        { concurrency: 1 }
      );

      const withoutHeader = yield* outcomeOf(authenticate(Headers.empty));

      assert.deepStrictEqual(outcomes.slice(0, 2), ["Success", "Success"]);

      assert.deepStrictEqual(
        new Set([...outcomes.slice(2), withoutHeader]),
        new Set(["Unauthorized"])
      );
    })
  );

  it.effect("the audit log has each token, its new limits and its end", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { rpc, user } = yield* join();
      const { id: userId, name: userName } = user;
      const { token } = yield* rpc("accessTokens.create", newToken);
      const accessTokenId = token.id;

      yield* rpc("accessTokens.limit", { accessTokenId, limits: readOnly });

      const limited = yield* tokensOf(rpc);

      yield* rpc("accessTokens.delete", { accessTokenId });

      const events = yield* db
        .select({ event: db.tables.auditEvents.event })
        .from(db.tables.auditEvents)
        .where(
          and(
            eq(db.tables.auditEvents.actorId, userId),
            eq(db.tables.auditEvents.subject, "accessToken")
          )
        )
        .orderBy(db.tables.auditEvents.id);

      assert.deepStrictEqual(limited, [
        { ...token, label: "laptop", limits: readOnly },
      ]);

      assert.deepStrictEqual(
        Arr.map(events, ({ event: { _tag, ...ids } }) => [_tag, ids]),
        [
          [
            "accessToken.created",
            { accessTokenId, userId, userName, limits: noLimits },
          ],
          [
            "accessToken.limited",
            { accessTokenId, userId, userName, limits: readOnly },
          ],
          ["accessToken.deleted", { accessTokenId, userId, userName }],
        ]
      );
    })
  );

  it.effect("a change without its audit event is undone", () =>
    Effect.gen(function* () {
      const { create, list } = yield* AccessTokens;
      const { id: userId } = (yield* invite()).user;
      const { token } = yield* create(userId, newToken);

      const undone = yield* Effect.gen(function* () {
        const broken = yield* AccessTokens;

        return [
          yield* isDefect(broken.create(userId, newToken)),
          yield* isDefect(broken.delete(userId, token.id)),
        ];
      }).pipe(
        Effect.provide(
          AccessTokens.layer.pipe(
            Layer.provide(
              Layer.succeed(Audit, { record: () => Effect.die("disk full") })
            )
          ),
          { local: true }
        )
      );

      const kept = yield* list(userId);

      assert.deepStrictEqual(undone, [true, true]);

      assert.deepStrictEqual(kept, [token]);
    })
  );
});
