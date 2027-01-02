import { assert } from "@effect/vitest";
import { onSqlite } from "@louver/server/test-databases";
import { shortTurns } from "@louver/server/test-trace";
import * as Effect from "effect/Effect";
import * as Base64Url from "effect/encoding/Base64Url";
import * as Fiber from "effect/Fiber";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import {
  Tokens,
  requestTokens,
  signingAssistant,
  slowWebsite,
} from "#test/setup/assistant.ts";
import { withoutTable } from "#test/setup/endings.ts";
import { Owner, openBrowser } from "#test/setup/installation.ts";
import {
  Services,
  connectUser,
  outcomeWith,
} from "#test/setup/user/connected-user.ts";

const SentTokens = Schema.Struct({
  access_token: Schema.String,
  refresh_token: Schema.String,
});

const badRequest = HttpStatus.fromLiteral("BadRequest");

const header = Base64Url.encode(`{"alg":"ES256"}`);
const claims = Base64Url.encode(`{"sub":"${signingAssistant.id}"}`);

onSqlite(Services.pipe(Layer.provideMerge(shortTurns)), (it) => {
  it.effect(
    "an assistant keeps its refresh token when Louver cannot save the new tokens",
    () =>
      Effect.gen(function* () {
        const { refresh } = yield* connectUser();

        const { status } = yield* refresh.pipe(
          withoutTable("louver_oauth_access_tokens")
        );

        const { access_token: token } = yield* Effect.flatMap(
          refresh,
          HttpClientResponse.schemaBodyJson(Tokens)
        );

        const outcome = yield* outcomeWith(token);

        assert.strictEqual(
          status,
          HttpStatus.fromLiteral("InternalServerError")
        );

        assert.strictEqual(outcome, "Success");
      })
  );

  it.effect(
    "an assistant that refreshes twice at once gets the same tokens twice",
    () =>
      Effect.gen(function* () {
        const { refresh } = yield* connectUser();

        const refreshed = Effect.flatMap(
          refresh,
          HttpClientResponse.schemaBodyJson(SentTokens)
        );

        const [first, second] = yield* Effect.all([refreshed, refreshed], {
          concurrency: "unbounded",
        });

        assert.deepStrictEqual(first, second);
      })
  );

  it.effect(
    "other people can save while Louver waits for the keys of an assistant",
    () =>
      Effect.gen(function* () {
        const { createLink, user: owner } = yield* Owner;
        const { client: assistant } = yield* openBrowser();
        const website = yield* slowWebsite;

        yield* website.hold(signingAssistant.keys);

        const request = yield* requestTokens(assistant, {
          client_assertion: `${header}.${claims}.signature`,
          client_assertion_type:
            "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
          client_id: signingAssistant.id,
          code: "code",
          grant_type: "authorization_code",
        }).pipe(Effect.forkChild);

        yield* website.asked;

        yield* createLink(owner.id);

        yield* website.answer;

        const { status } = yield* Fiber.join(request);

        assert.strictEqual(status, badRequest);
      })
  );
});
