import { assert, vi } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { Secrets } from "@louver/server/secrets";
import { onSqlite } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Record from "effect/Record";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { AuthTables } from "#auth/auth-tables.ts";
import {
  Tokens,
  authorize,
  refreshWith,
  websiteOutage,
} from "#test/setup/assistant.ts";
import { Owner, join, openBrowser } from "#test/setup/installation.ts";
import {
  Services,
  connectUser,
  outcomeWith,
} from "#test/setup/user/connected-user.ts";

const ok = HttpStatus.fromLiteral("Ok");
const badRequest = HttpStatus.fromLiteral("BadRequest");
const forbidden = HttpStatus.fromLiteral("Forbidden");

const Metadata = Schema.Struct({
  introspection_endpoint: Schema.String,
  revocation_endpoint: Schema.String,
  token_endpoint: Schema.String,
});

const later = (duration: Duration.Input) =>
  Effect.acquireRelease(
    Effect.sync(() =>
      vi
        .useFakeTimers({ toFake: ["Date"] })
        .advanceTimersByTime(Duration.toMillis(duration))
    ),
    () => Effect.sync(() => vi.useRealTimers())
  );

onSqlite(Services, (it) => {
  it.effect("the assistants of a removed user are out at once", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { refresh, token, user } = yield* connectUser();

      yield* askOwner("users.remove", { userId: user.id });

      const outcomeAfterRemoval = yield* outcomeWith(token);

      assert.strictEqual(outcomeAfterRemoval, "Unauthorized");

      assert.strictEqual((yield* refresh).status, badRequest);
    })
  );

  it.effect("a sign-out leaves an assistant only its refresh token", () =>
    Effect.gen(function* () {
      const { post, refresh, rpc, token } = yield* connectUser();

      yield* post("/sign-out", {});

      const outcomeForUser = yield* outcomeOf(rpc("users.current", undefined));

      const outcomeForAssistant = yield* outcomeWith(token);

      assert.strictEqual(outcomeForUser, "Unauthorized");

      assert.strictEqual(outcomeForAssistant, "Unauthorized");

      assert.strictEqual((yield* refresh).status, ok);
    })
  );

  it.effect("an assistant can refresh while the user signs out", () =>
    Effect.gen(function* () {
      const { post, refresh } = yield* connectUser();

      const [{ status }] = yield* Effect.all([refresh, post("/sign-out", {})], {
        concurrency: "unbounded",
      });

      assert.strictEqual(status, ok);
    })
  );

  it.effect("an assistant can refresh while its website is down", () =>
    Effect.gen(function* () {
      const { refresh } = yield* connectUser();

      yield* websiteOutage;

      yield* later("2 hours");

      assert.strictEqual((yield* refresh).status, ok);
    })
  );

  it.effect("an old refresh token ends the access that came from it", () =>
    Effect.gen(function* () {
      const { assistant, refresh } = yield* connectUser();

      const tokens = yield* Effect.flatMap(
        refresh,
        HttpClientResponse.schemaBodyJson(Tokens)
      );

      yield* later("1 minute");

      const outcomeBefore = yield* outcomeWith(tokens.access_token);
      const { status: statusOfOld } = yield* refresh;
      const outcomeAfter = yield* outcomeWith(tokens.access_token);
      const { status: statusOfNew } = yield* refreshWith(assistant, tokens);

      assert.strictEqual(outcomeBefore, "Success");

      assert.strictEqual(statusOfOld, badRequest);

      assert.strictEqual(outcomeAfter, "Unauthorized");

      assert.isDefined(tokens.refresh_token);

      assert.strictEqual(statusOfNew, badRequest);
    })
  );

  it.effect("an old token is worth nothing", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { oauthAccessTokens } = yield* AuthTables;
      const { token, user } = yield* connectUser();

      yield* db
        .update(oauthAccessTokens)
        .set({ expiresAt: yield* DateTime.nowAsDate })
        .where(eq(oauthAccessTokens.userId, user.id));

      const outcomeAfterExpiry = yield* outcomeWith(token);

      assert.strictEqual(outcomeAfterExpiry, "Unauthorized");
    })
  );

  it.effect("an assistant gets no more than the user agrees to", () =>
    Effect.gen(function* () {
      const { token } = yield* connectUser({ scope: "offline_access" });
      const outcomeWithoutScope = yield* outcomeWith(token);

      assert.strictEqual(outcomeWithoutScope, "Unauthorized");
    })
  );

  it.effect("the database keeps no usable token", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { oauthAccessTokens } = yield* AuthTables;
      const { hash } = yield* Secrets;
      const { token, user } = yield* connectUser();

      const rows = yield* db
        .select({ stored: oauthAccessTokens.token })
        .from(oauthAccessTokens)
        .where(eq(oauthAccessTokens.userId, user.id));

      assert.deepStrictEqual(rows, [
        { stored: yield* hash(Redacted.value(token)) },
      ]);
    }).pipe(Effect.provide(Secrets.layer))
  );

  it.effect("several users can sign in to a new assistant at once", () =>
    Effect.gen(function* () {
      const users = yield* Effect.all([join(), join(), join()], {
        concurrency: "unbounded",
      });

      const pages = yield* Effect.forEach(
        users,
        ({ client }) => authorize(client, "https://new.test/client.json"),
        { concurrency: "unbounded" }
      );

      assert.isTrue(Arr.every(pages, Str.startsWith("/consent?")));
    })
  );

  it.effect("every address in the metadata has an answer", () =>
    Effect.gen(function* () {
      const { client } = yield* openBrowser({
        origin: "https://assistant.test",
      });

      const metadata = yield* client
        .get("/.well-known/oauth-authorization-server/louver/auth")
        .pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(Metadata)));

      const statuses = yield* Effect.forEach(
        Record.values(metadata),
        (address) =>
          Effect.map(
            client.post(new URL(address).pathname),
            ({ status }) => status
          ),
        { concurrency: "unbounded" }
      );

      assert.notInclude(statuses, forbidden);

      assert.notInclude(statuses, HttpStatus.fromLiteral("NotFound"));
    })
  );
});
