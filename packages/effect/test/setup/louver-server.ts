import { inspect } from "node:util";

import { createLouver } from "@louver/js";
import type { Editor } from "@louver/js";
import * as Clock from "effect/Clock";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";

import { Flags, createMemory } from "./app.ts";
import { forJs } from "./js-app.ts";

export const unknownKey = `louver_server_${Str.repeat(43)("a")}`;

/** Shows everything in the spans or the messages of a log, also what their classes hide. */
export const showAll = (value: Parameters<typeof inspect>[0]) =>
  inspect(value, { customInspect: false, depth: Number.POSITIVE_INFINITY });

const intercept = (handler: (request: Request) => Effect.Effect<Response>) => {
  const open = new Set<TransformStreamDefaultController<Uint8Array>>();

  return {
    endAnswers: Effect.sync(() => {
      for (const answer of open) {
        answer.terminate();
      }

      open.clear();
    }),
    handler: (request: Request) =>
      Effect.map(handler(request), ({ body, headers, status }) => {
        const passOn = new TransformStream<Uint8Array, Uint8Array<ArrayBuffer>>(
          {
            start: (answer) => {
              open.add(answer);
            },
          }
        );

        return new Response(body?.pipeThrough(passOn), { headers, status });
      }),
    sendToAll: (text: string) =>
      Effect.sync(() => {
        for (const answer of open) {
          answer.enqueue(new TextEncoder().encode(text));
        }
      }),
  };
};

/** A server with the flags of an app, and a key of each kind. `edit` changes the flags there. `sendToAll` adds text to the answers that are open, and `endAnswers` ends them. */
export const openLouver = Effect.gen(function* () {
  const { database } = createMemory();

  const { as, forClient, get, handler } = createLouver({
    database: forJs(database),
  });

  const people = as({ id: "1", role: "admin" });

  const createKey = (kind: "client" | "server") =>
    Effect.promise(() => people.createSdkKey({ kind, name: "Mails" }));

  return {
    ...intercept((request) => Effect.promise(() => handler(request))),
    edit: (change: (people: Editor) => Promise<void>) =>
      Effect.promise(() => change(people)),
    forClient,
    get,
    keys: {
      client: yield* createKey("client"),
      server: yield* createKey("server"),
      unknown: unknownKey,
    },
  };
});

/** Lets `handler` answer everything that an effect sends, if the effect gets `services`. `log` has all its warnings with everything in them, and `requests` all requests and the second of each. */
export const recordRequests = Effect.fnUntraced(function* (
  handler: (request: Request) => Effect.Effect<Response>
) {
  const clock = yield* Clock.Clock;
  const log: string[] = [];
  const requests: { readonly at: number; readonly request: Request }[] = [];

  const services = yield* Effect.context();

  const answer: typeof fetch = (input, init) => {
    const request = new Request(input, init);

    requests.push({ at: clock.currentTimeMillisUnsafe() / 1000, request });

    return Effect.runPromiseWith(services)(handler(request));
  };

  const Log = Logger.layer([
    Logger.make(({ message }) => {
      log.push(showAll(message));
    }),
  ]);

  return {
    log,
    requests,
    services: yield* Log.pipe(
      Layer.merge(Layer.succeed(FetchHttpClient.Fetch, answer)),
      Layer.build
    ),
  };
});

/** Starts a service that reads the flags of a server, until the scope ends. `handler` answers its requests, and `recordRequests` explains the rest. */
export const connect = Effect.fnUntraced(function* (
  handler: (request: Request) => Effect.Effect<Response>,
  {
    sdkKey = unknownKey,
    url = "https://louver.example.com",
  }: { readonly sdkKey?: string; readonly url?: string } = {}
) {
  const { services, ...recorded } = yield* recordRequests(handler);

  const context = yield* Flags.layer({
    sdkKey: Config.succeed(Redacted.make(sdkKey)),
    url,
  }).pipe(Layer.build, Effect.provide(services));

  return { ...Context.get(context, Flags), ...recorded };
});

/** Lets time pass on the clock of the test, and waits for the promises of `fetch` after each step. */
export const passSeconds = Effect.fnUntraced(function* (
  seconds: number,
  step = 1
) {
  for (let passed = 0; passed < seconds; passed += step) {
    yield* TestClock.adjust(`${step} seconds`);

    yield* TestClock.withLive(Effect.sleep("2 millis"));
  }
});
