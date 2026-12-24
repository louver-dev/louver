import { assert } from "@effect/vitest";
import { AccessTokens } from "@louver/auth/access-tokens";
import { Users } from "@louver/auth/users";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import { Database } from "@louver/db/database";
import { Audit } from "@louver/server/audit";
import { onEachDatabase } from "@louver/server/test-databases";
import { isDefect, outcomeOf } from "@louver/server/test-shop";
import { eq } from "drizzle-orm";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "../../src/auth-tables.ts";
import { Owner, invite, join } from "../setup/installation.ts";
import { InstallationWithOwner } from "../setup/node.ts";

const name = NameSchema.make("laptop");

const authenticate = Effect.fnUntraced(function* (authorization: string) {
  const tokens = yield* AccessTokens;

  return yield* tokens.authenticate(Headers.fromInput({ authorization }));
});

const authenticateWith = (secret: Redacted.Redacted) =>
  authenticate(`Bearer ${Redacted.value(secret)}`);

const Services = Layer.mergeAll(AccessTokens.layer, AuthTables.layer).pipe(
  Layer.provideMerge(InstallationWithOwner)
);

onEachDatabase(Services, (it) => {
  it.effect("a token acts as its user until the user deletes it", () =>
    Effect.gen(function* () {
      const { rpc, user } = yield* join();
      const { secret, token } = yield* rpc("accessTokens.create", { name });
      const other = yield* rpc("accessTokens.create", { name });

      assert.deepStrictEqual(yield* authenticateWith(secret), user);
      assert.isTrue(Redacted.value(secret).endsWith(token.lastCharacters));
      assert.deepStrictEqual(yield* rpc("accessTokens.list", undefined), [
        token,
        other.token,
      ]);

      yield* rpc("accessTokens.delete", { accessTokenId: token.id });

      assert.strictEqual(
        yield* outcomeOf(authenticateWith(secret)),
        "Unauthorized"
      );
      assert.deepStrictEqual(yield* authenticateWith(other.secret), user);
      assert.deepStrictEqual(yield* rpc("accessTokens.list", undefined), [
        other.token,
      ]);
    })
  );

  it.effect("nobody sees or deletes the token of another user", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { rpc, user } = yield* join();
      const { secret, token } = yield* rpc("accessTokens.create", { name });

      assert.deepStrictEqual(
        yield* askOwner("accessTokens.list", undefined),
        []
      );
      assert.strictEqual(
        yield* outcomeOf(
          askOwner("accessTokens.delete", { accessTokenId: token.id })
        ),
        "AccessTokenNotFound"
      );
      assert.deepStrictEqual(yield* authenticateWith(secret), user);
    })
  );

  it.effect("the database keeps no usable secret", () =>
    Effect.gen(function* () {
      const { select } = yield* Database;
      const { accessTokens } = yield* AuthTables;
      const { create } = yield* AccessTokens;
      const { user } = yield* invite();
      const { secret, token } = yield* create(user.id, name);
      const random = Redacted.value(secret).slice("louver_token_".length);

      const rows = yield* select()
        .from(accessTokens)
        .where(eq(accessTokens.id, token.id));

      const stored = rows.flatMap((row) => Object.values(row)).map(String);

      assert.isNotEmpty(stored);
      assert.deepStrictEqual(
        stored.filter((value) => value.includes(random)),
        []
      );
    })
  );

  it.effect("the tokens of a removed user are gone", () =>
    Effect.gen(function* () {
      const { $count } = yield* Database;
      const { accessTokens } = yield* AuthTables;
      const { create } = yield* AccessTokens;
      const { rpc: askOwner } = yield* Owner;
      const { user } = yield* invite();
      const { id: userId } = user;
      const { secret } = yield* create(userId, name);

      yield* askOwner("users.remove", { userId });

      assert.strictEqual(
        yield* outcomeOf(authenticateWith(secret)),
        "Unauthorized"
      );
      assert.strictEqual(
        yield* $count(accessTokens, eq(accessTokens.userId, userId)),
        0
      );
      assert.strictEqual(
        yield* outcomeOf(create(userId, name)),
        "UserNotFound"
      );
    })
  );

  it.effect("a new password from a link deletes the tokens of the user", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { rpc, setPassword, user } = yield* join();
      const other = yield* join();
      const { secret } = yield* rpc("accessTokens.create", { name });
      const kept = yield* other.rpc("accessTokens.create", { name });

      const link = yield* askOwner("users.createPasswordLink", {
        userId: user.id,
      });

      assert.deepStrictEqual(yield* authenticateWith(secret), user);

      yield* setPassword(link);

      assert.strictEqual(
        yield* outcomeOf(authenticateWith(secret)),
        "Unauthorized"
      );
      assert.deepStrictEqual(yield* authenticateWith(kept.secret), other.user);
    })
  );

  it.effect("only a bearer header with the whole secret is accepted", () =>
    Effect.gen(function* () {
      const tokens = yield* AccessTokens;
      const { user } = yield* invite();
      const created = yield* tokens.create(user.id, name);
      const secret = Redacted.value(created.secret);

      const outcomes = yield* Effect.forEach(
        [
          `Bearer ${secret}`,
          `bearer ${secret}`,
          "",
          "Bearer",
          "Bearer ",
          secret,
          `Basic ${secret}`,
          `Bearer${secret}`,
          `Bearer ${secret} ${secret}`,
          `Bearer ${secret.slice(0, -1)}`,
          `Bearer ${secret.toUpperCase()}`,
        ],
        (header) => outcomeOf(authenticate(header)),
        { concurrency: 1 }
      );

      const withoutHeader = yield* outcomeOf(
        tokens.authenticate(Headers.empty)
      );

      assert.deepStrictEqual(outcomes.slice(0, 2), ["Success", "Success"]);
      assert.deepStrictEqual(
        new Set([...outcomes.slice(2), withoutHeader]),
        new Set(["Unauthorized"])
      );
    })
  );

  it.effect("a token has the current roles of its user", () =>
    Effect.gen(function* () {
      const { rolesOf } = yield* Users;
      const { create } = yield* AccessTokens;
      const { rpc: askOwner } = yield* Owner;
      const { user: invited } = yield* invite();
      const { id: userId } = invited;
      const { secret } = yield* create(userId, name);
      const user = yield* authenticateWith(secret);
      const roles = rolesOf(user.id);

      const { id: projectId } = yield* askOwner("projects.create", {
        key: EntityKeySchema.make(SecureRandom.uuidV7Unsafe()),
        name,
      });

      const setRole = (role: "admin" | "viewer") =>
        askOwner("members.set", { projectId, role, userId });

      const setOwner = (owner: boolean) =>
        askOwner("users.setOwner", { owner, userId });

      const none = yield* roles;
      const viewer = yield* Effect.andThen(setRole("viewer"), roles);
      const admin = yield* Effect.andThen(setRole("admin"), roles);
      const owner = yield* Effect.andThen(setOwner(true), roles);
      const demoted = yield* Effect.andThen(setOwner(false), roles);

      assert.deepStrictEqual(
        [none, viewer, admin, owner, demoted],
        [
          new Map(),
          new Map([[projectId, "viewer"]]),
          new Map([[projectId, "admin"]]),
          "everything",
          new Map([[projectId, "admin"]]),
        ]
      );
    })
  );

  it.effect("the audit log has the ids of each created and deleted token", () =>
    Effect.gen(function* () {
      const { select, tables } = yield* Database;
      const { rpc, user } = yield* join();
      const { id: userId } = user;
      const { token } = yield* rpc("accessTokens.create", { name });
      const accessTokenId = token.id;
      yield* rpc("accessTokens.delete", { accessTokenId });

      const events = yield* select({ event: tables.auditEvents.event })
        .from(tables.auditEvents)
        .where(eq(tables.auditEvents.actorId, userId))
        .orderBy(tables.auditEvents.id);

      assert.deepStrictEqual(
        events.map(({ event: { _tag, ...ids } }) => [_tag, ids]),
        [
          ["accessToken.created", { accessTokenId, userId }],
          ["accessToken.deleted", { accessTokenId, userId }],
        ]
      );
    })
  );

  it.effect("a change without its audit event is undone", () =>
    Effect.gen(function* () {
      const { create, list } = yield* AccessTokens;
      const { id: userId } = (yield* invite()).user;
      const { token } = yield* create(userId, name);

      const undone = yield* Effect.gen(function* () {
        const broken = yield* AccessTokens;

        return [
          yield* isDefect(broken.create(userId, name)),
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

      assert.deepStrictEqual(undone, [true, true]);
      assert.deepStrictEqual(yield* list(userId), [token]);
    })
  );
});
