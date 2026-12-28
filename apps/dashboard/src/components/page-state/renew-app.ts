import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { RenewApp } from "./guarded-page.ts";

const importMap = document.querySelector('script[type="importmap"]');
const thisVersion = `${import.meta.url} ${importMap?.textContent ?? ""}`;
const storageKey = `louver:renewed:${thisVersion}`;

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

  const canLoad = Effect.suspend(() => http.head(location.href)).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.provideService(FetchHttpClient.RequestInit, { cache: "no-store" }),
    Effect.isSuccess
  );

  const renew = reload.pipe(
    Effect.when(isFirstTime),
    Effect.when(canLoad),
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
 * files. It does so once in a tab for each version, and only when the server has the page: a proxy
 * that answers for a server that starts again would show its own error in place of the page.
 */
export const renewApp = makeRenew.pipe(
  Effect.map(({ renew }) => renew),
  Layer.effect(RenewApp),
  Layer.provide(FetchHttpClient.layer)
);
