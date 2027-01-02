import assert from "node:assert/strict";

import { auditWithNames } from "@louver/auth/audit";
import { layer } from "@louver/db/durable-object";
import type { DurableObject } from "@louver/db/test-durable-object";
import { durableObject } from "@louver/db/test-durable-object";
import { UserNames } from "@louver/server/audit";
import * as Arr from "effect/Array";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpEffect from "effect/http/HttpEffect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";

import { connect, refreshWith } from "./assistant.ts";
import {
  Owner,
  Routes,
  installationWith,
  invite,
  join,
  openBrowser,
} from "./installation.ts";
import { baseUrl } from "./services.ts";
import { isSignedIn, joinWithAuthenticator } from "./two-factor.ts";

const Client = Layer.effect(
  HttpClient.HttpClient,
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    const louver = yield* HttpRouter.toHttpEffect(Routes);
    const handle = HttpEffect.toWebHandler(louver);

    return client.pipe(
      HttpClient.mapRequest(HttpClientRequest.prependUrl(baseUrl)),
      HttpClient.transformResponse(
        Effect.provideService(FetchHttpClient.Fetch, (...request) =>
          handle(new Request(...request))
        )
      )
    );
  })
).pipe(Layer.provide([FetchHttpClient.layer, HttpServer.layerServices]));

const Installation = Owner.layer.pipe(
  Layer.provideMerge(installationWith(Client)),
  Layer.provideMerge(auditWithNames),
  Layer.provide(layer)
);

const badRequest = HttpStatus.fromLiteral("BadRequest");
const ok = HttpStatus.fromLiteral("Ok");

const oneBrowserUsesTheLink = Effect.gen(function* () {
  const { link, setPassword } = yield* invite();
  const other = yield* openBrowser();

  const statuses = yield* Effect.all(
    [setPassword(link), other.setPassword(link)],
    { concurrency: "unbounded" }
  );

  assert.deepEqual(new Set(statuses), new Set([badRequest, ok]));
});

const codeStartsSession = Effect.gen(function* () {
  const { authenticator, user } = yield* joinWithAuthenticator;
  const laptop = yield* openBrowser();

  yield* laptop.signIn(user.email);

  const needsCode = !(yield* isSignedIn(laptop));

  const status = yield* laptop.post("/two-factor/verify-totp", {
    code: yield* authenticator.code,
  });

  const isIn = yield* isSignedIn(laptop);

  assert.deepEqual([needsCode, status, isIn], [true, ok, true]);
});

const assistantRefreshes = Effect.gen(function* () {
  const { client: browser } = yield* join();

  const { client: assistant } = yield* openBrowser({
    origin: "https://assistant.test",
  });

  const tokens = yield* connect({ assistant, browser });
  const { status } = yield* refreshWith(assistant, tokens);

  assert.equal(status, ok);
});

const namesOfManyPeople = Effect.gen(function* () {
  const { user } = yield* Owner;
  const namesOf = yield* UserNames;
  const others = Arr.makeBy(250, () => SecureRandom.uuidV7Unsafe());
  const names = yield* namesOf([...others, user.id]);

  assert.deepEqual(names, new Map([[user.id, user.name]]));
});

export const Louver: DurableObject = durableObject({
  assistant: Effect.provide(assistantRefreshes, Installation),
  link: Effect.provide(oneBrowserUsesTheLink, Installation),
  "code of two-factor authentication": Effect.provide(
    codeStartsSession,
    Installation
  ),
  "names of many people": Effect.provide(namesOfManyPeople, Installation),
});
