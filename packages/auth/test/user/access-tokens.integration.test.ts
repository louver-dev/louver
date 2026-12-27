import { assert } from "@effect/vitest";
import { AccessTokens } from "@louver/auth/access-tokens";
import { Authentication } from "@louver/auth/authentication";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { Database } from "@louver/db/database";
import { Audit } from "@louver/server/audit";
import { Secrets } from "@louver/server/secrets";
import { onEachDatabase } from "@louver/server/test-databases";
import { isDefect, outcomeOf } from "@louver/server/test-shop";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Headers from "effect/http/Headers";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { AuthTables } from "../../src/auth-tables.ts";
import { Services } from "../setup/connected-user.ts";
import { Owner, invite, join } from "../setup/installation.ts";

const newToken = {
  expiresAt: Option.none(),
  limits: noLimits,
  name: NameSchema.make("laptop"),
};

const authenticate = Effect.fnUntraced(function* (authorization: string) {
  const authentication = yield* Authentication;

  const { user } = yield* authentication.authenticate(
    Headers.fromInput({ authorization })
  );

  return user;
});

const authenticateWith = (secret: Redacted.Redacted) =>
  authenticate(`Bearer ${Redacted.value(secret)}`);

onEachDatabase(Services, (it) => {
  it.effect("a token acts as its user until the user deletes it", () =>
    Effect.gen(function* () {
      const { rpc, user } = yield* join();
      const { secret, token } = yield* rpc("accessTokens.create", newToken);
      const other = yield* rpc("accessTokens.create", newToken);

      const actor = yield* authenticateWith(secret);
      const beforeDeletion = yield* rpc("accessTokens.list", undefined);

      assert.deepStrictEqual(actor, user);

      assert.isTrue(Str.endsWith(Redacted.value(secret), token.lastCharacters));

      assert.deepStrictEqual(beforeDeletion, [token, other.token]);

      yield* rpc("accessTokens.delete", { accessTokenId: token.id });

      const deletedOutcome = yield* authenticateWith(secret).pipe(outcomeOf);
      const actorOfOther = yield* authenticateWith(other.secret);
      const afterDeletion = yield* rpc("accessTokens.list", undefined);

      assert.strictEqual(deletedOutcome, "Unauthorized");

      assert.deepStrictEqual(actorOfOther, user);

      assert.deepStrictEqual(afterDeletion, [other.token]);
    })
  );

  it.effect("nobody sees or deletes the token of another user", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { rpc, user } = yield* join();
      const { secret, token } = yield* rpc("accessTokens.create", newToken);

      const seenByOwner = yield* askOwner("accessTokens.list", undefined);

      const deletionByOwner = yield* outcomeOf(
        askOwner("accessTokens.delete", { accessTokenId: token.id })
      );

      const actor = yield* authenticateWith(secret);

      assert.deepStrictEqual(seenByOwner, []);

      assert.strictEqual(deletionByOwner, "AccessTokenNotFound");

      assert.deepStrictEqual(actor, user);
    })
  );

  it.effect("the database keeps no usable secret", () =>
    Effect.gen(function* () {
      const { select } = yield* Database;
      const { accessTokens } = yield* AuthTables;
      const { create } = yield* AccessTokens;
      const { hash } = yield* Secrets;
      const { user } = yield* invite();
      const { secret, token } = yield* create(user.id, newToken);
      const plain = Redacted.value(secret);
      const random = Str.slice(plain, "louver_token_".length);

      const rows = yield* select()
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
      const { $count } = yield* Database;
      const { accessTokens } = yield* AuthTables;
      const { create } = yield* AccessTokens;
      const { rpc: askOwner } = yield* Owner;
      const { user } = yield* invite();
      const { id: userId } = user;
      const { secret } = yield* create(userId, newToken);

      yield* askOwner("users.remove", { userId });

      const outcomeAfterRemoval =
        yield* authenticateWith(secret).pipe(outcomeOf);

      const tokensLeft = yield* $count(
        accessTokens,
        eq(accessTokens.userId, userId)
      );

      const creation = yield* outcomeOf(create(userId, newToken));

      assert.strictEqual(outcomeAfterRemoval, "Unauthorized");

      assert.strictEqual(tokensLeft, 0);

      assert.strictEqual(creation, "UserNotFound");
    })
  );

  it.effect("a new password from a link deletes the tokens of the user", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { rpc, setPassword, user } = yield* join();
      const other = yield* join();
      const { secret } = yield* rpc("accessTokens.create", newToken);
      const kept = yield* other.rpc("accessTokens.create", newToken);

      const link = yield* askOwner("users.createPasswordLink", {
        userId: user.id,
      });

      const actorBeforeReset = yield* authenticateWith(secret);

      assert.deepStrictEqual(actorBeforeReset, user);

      yield* setPassword(link);

      const outcomeAfterReset = yield* authenticateWith(secret).pipe(outcomeOf);
      const actorOfKept = yield* authenticateWith(kept.secret);

      assert.strictEqual(outcomeAfterReset, "Unauthorized");

      assert.deepStrictEqual(actorOfKept, other.user);
    })
  );

  it.effect("only a bearer header with the whole secret is accepted", () =>
    Effect.gen(function* () {
      const { create } = yield* AccessTokens;
      const authentication = yield* Authentication;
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
        (header) => outcomeOf(authenticate(header)),
        { concurrency: 1 }
      );

      const withoutHeader = yield* outcomeOf(
        authentication.authenticate(Headers.empty)
      );

      assert.deepStrictEqual(outcomes.slice(0, 2), ["Success", "Success"]);

      assert.deepStrictEqual(
        new Set([...outcomes.slice(2), withoutHeader]),
        new Set(["Unauthorized"])
      );
    })
  );

  it.effect("the audit log has the ids of each created and deleted token", () =>
    Effect.gen(function* () {
      const { select, tables } = yield* Database;
      const { rpc, user } = yield* join();
      const { id: userId, name: userName } = user;
      const { token } = yield* rpc("accessTokens.create", newToken);
      const accessTokenId = token.id;

      yield* rpc("accessTokens.delete", { accessTokenId });

      const events = yield* select({ event: tables.auditEvents.event })
        .from(tables.auditEvents)
        .where(eq(tables.auditEvents.actorId, userId))
        .orderBy(tables.auditEvents.id);

      assert.deepStrictEqual(
        Arr.map(events, ({ event: { _tag, ...ids } }) => [_tag, ids]),
        [
          [
            "accessToken.created",
            { accessTokenId, userId, userName, limits: noLimits },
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
