import { assert, vi } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { Secrets } from "@louver/server/secrets";
import { onEachDatabase } from "@louver/server/test-databases";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Record from "effect/Record";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { AuthTables } from "../../src/auth-tables.ts";
import { authorize, websiteOutage } from "../setup/assistant.ts";
import {
  Services,
  authenticateWith,
  connectUser,
  outcomeWith,
} from "../setup/connected-user.ts";
import { Owner, join, openBrowser } from "../setup/installation.ts";

const ok = HttpStatus.fromLiteral("Ok");
const badRequest = HttpStatus.fromLiteral("BadRequest");
const forbidden = HttpStatus.fromLiteral("Forbidden");

const Metadata = Schema.Struct({
  introspection_endpoint: Schema.String,
  revocation_endpoint: Schema.String,
  token_endpoint: Schema.String,
});

const twoHoursLater = Effect.acquireRelease(
  Effect.sync(() =>
    vi.useFakeTimers({ toFake: ["Date"] }).advanceTimersByTime(7_200_000)
  ),
  () => Effect.sync(() => vi.useRealTimers())
);

onEachDatabase(Services, (it) => {
  it.effect("an assistant acts as the user who agreed", () =>
    Effect.gen(function* () {
      const { refresh, token, user } = yield* connectUser();
      const actor = yield* authenticateWith(token);

      assert.deepStrictEqual(actor, user);

      assert.strictEqual((yield* refresh).status, ok);
    })
  );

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

  it.effect("after the user signs out, the assistant needs a new token", () =>
    Effect.gen(function* () {
      const { post, refresh, token } = yield* connectUser();

      yield* post("/sign-out", {});

      const outcomeAfterSignOut = yield* outcomeWith(token);

      assert.strictEqual(outcomeAfterSignOut, "Unauthorized");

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

      yield* twoHoursLater;

      assert.strictEqual((yield* refresh).status, ok);
    })
  );

  it.effect("an old token is worth nothing", () =>
    Effect.gen(function* () {
      const { update } = yield* Database;
      const { oauthAccessTokens } = yield* AuthTables;
      const { token, user } = yield* connectUser();

      yield* update(oauthAccessTokens)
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

  it.effect("another website cannot agree for the user", () =>
    Effect.gen(function* () {
      const evil = yield* openBrowser({ origin: "https://evil.test" });

      const consentStatus = yield* evil.post("/oauth2/consent", {
        accept: true,
      });

      assert.strictEqual(consentStatus, forbidden);
    })
  );

  it.effect("the database keeps no usable token", () =>
    Effect.gen(function* () {
      const { select } = yield* Database;
      const { oauthAccessTokens } = yield* AuthTables;
      const { hash } = yield* Secrets;
      const { token, user } = yield* connectUser();

      const rows = yield* select({ stored: oauthAccessTokens.token })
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
