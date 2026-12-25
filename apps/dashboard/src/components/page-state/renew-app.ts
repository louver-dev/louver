import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { RenewApp } from "./guarded-page.ts";

const thisApp = import.meta.url;
const storageKey = `louver:renewed:${thisApp}`;

const isFirstTime = Effect.try({
  catch: () => "blocked" as const,
  try: () => {
    const isKnown = sessionStorage.getItem(storageKey) !== null;

    sessionStorage.setItem(storageKey, "yes");

    return !isKnown;
  },
}).pipe(Effect.orElseSucceed(() => false));

const reload = Effect.sync(() => {
  location.reload();
});

const makeRenew = Effect.gen(function* () {
  const http = yield* HttpClient.HttpClient;
  const scope = yield* Effect.scope;

  const missingCode = yield* Stream.fromEventListener(
    globalThis,
    "vite:preloadError"
  ).pipe(Stream.runHead, Effect.forkScoped({ startImmediately: true }));

  const hasServer = http
    .head(thisApp)
    .pipe(
      Effect.provideService(FetchHttpClient.RequestInit, { cache: "no-store" }),
      Effect.isSuccess
    );

  const renew = reload.pipe(
    Effect.when(isFirstTime),
    Effect.when(hasServer),
    Effect.asVoid
  );

  return {
    renew: missingCode.pipe(
      Fiber.join,
      Effect.andThen(renew),
      Effect.forkIn(scope),
      Effect.asVoid
    ),
  };
});

/**
 * Loads the page again when code of it is missing, because an update of Louver removes the old
 * files. It does so once in a tab for each version, and not while the server does not answer.
 */
export const renewApp = makeRenew.pipe(
  Effect.map(({ renew }) => renew),
  Layer.effect(RenewApp),
  Layer.provide(FetchHttpClient.layer)
);
