import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientError from "effect/http/HttpClientError";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";

import {
  ServerErrorNews,
  ServerErrorSchema,
  asChange,
  serverErrorNews,
} from "#dashboard/api/server-error-news.ts";
import { AuthClient } from "#dashboard/api/services/auth-client.ts";
import { LiveClient } from "#dashboard/api/services/live-client.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { kiosk } from "#test/setup/kiosk.ts";
import { textOf } from "#test/setup/louver/server-mood.ts";

const requestId = "01a2d1c9-3cb4-770d-b81c-2524713784b0";

const slowId = "01a2d1c9-3cb5-7a11-93de-41f0c7aa52e6";

const headers = { "x-request-id": requestId };

const exitWith = (reason: string) => (request: string) => {
  const [id = ""] = /(?<="id":)[^,]+/u.exec(request) ?? [];

  return `{"_tag":"Exit","requestId":${id},"exit":{"_tag":"Failure","cause":[${reason}]}}\n`;
};

const crash = exitWith('{"_tag":"Die","defect":"Internal Server Error"}');

const refusal = exitWith('{"_tag":"Fail","error":{"_tag":"Unauthorized"}}');

const halfAnswer = () =>
  new ReadableStream({
    pull: (controller) => {
      controller.error(new TypeError("network error"));
    },
    start: (controller) => {
      controller.enqueue(new TextEncoder().encode('{"_tag":"Exit","req'));
    },
  });

const pageWith = (status: HttpStatus.Literal) => ({
  headers,
  status: HttpStatus.fromLiteral(status),
});

const clients = Layer.mergeAll(
  AuthClient.layer,
  LiveClient.layer,
  LouverClient.layer
);

const calls = {
  auth: Effect.flatMap(AuthClient, ({ get }) =>
    Effect.ignore(get("/get-session", { success: Schema.Unknown }))
  ),
  change: Effect.flatMap(LouverClient, (louver) =>
    Effect.ignore(louver["environments.list"]({ projectId: kiosk.id }))
  ).pipe(asChange),
  live: Effect.flatMap(LiveClient, ({ followVersion }) =>
    followVersion({ projectId: kiosk.id }).pipe(Stream.runDrain, Effect.ignore)
  ),
  signOut: Effect.flatMap(AuthClient, ({ post }) =>
    Effect.ignore(post("/sign-out", { body: {}, success: Schema.Unknown }))
  ),
  louver: Effect.flatMap(LouverClient, (louver) =>
    Effect.ignore(louver["environments.list"]({ projectId: kiosk.id }))
  ),
  user: Effect.flatMap(LouverClient, (louver) =>
    Effect.ignore(louver["users.current"]())
  ),
};

const both = Effect.all([calls.louver, calls.user], {
  concurrency: "unbounded",
  discard: true,
});

const reportedAfter = Effect.fnUntraced(function* (
  call: Effect.Effect<void, never, AuthClient | LiveClient | LouverClient>,
  answer: (request: HttpClientRequest.HttpClientRequest) => Response
) {
  const reported = yield* Ref.make<readonly (typeof ServerErrorSchema.Type)[]>(
    []
  );

  const listening = ServerErrorNews.pipe(
    Effect.flatMap(({ all }) =>
      all.pipe(
        Stream.runForEach((news) =>
          Ref.update(reported, Arr.appendAll(Option.toArray(news)))
        ),
        Effect.forkScoped({ startImmediately: true })
      )
    ),
    Layer.effectDiscard,
    Layer.provideMerge(serverErrorNews())
  );

  const server = Layer.mergeAll(
    listening,
    Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.makeWith<
        HttpClientError.HttpClientError,
        never,
        HttpClientError.HttpClientError,
        never
      >(
        Effect.map((request) =>
          HttpClientResponse.fromWeb(request, answer(request))
        ),
        Effect.succeed
      )
    )
  );

  yield* call.pipe(
    Effect.provide(Layer.provide(clients, server)),
    Effect.forkScoped({ startImmediately: true })
  );

  yield* TestClock.adjust("20 seconds");

  return yield* Ref.get(reported);
});

describe("an error of the server", () => {
  it.effect.each([
    {
      answer: (request: string) => new Response(crash(request), { headers }),
      call: "louver",
      what: "a call that stopped",
    },
    {
      answer: () =>
        new Response('{"_tag":"Defect","defect":"Internal Server Error"}\n', {
          headers,
        }),
      call: "louver",
      what: "an error for all calls of an answer",
    },
    {
      answer: () => new Response(null, pageWith("InternalServerError")),
      call: "louver",
      what: "a page instead of an answer",
    },
    {
      answer: () => new Response(null, pageWith("InternalServerError")),
      call: "auth",
      what: "a call about the session",
    },
    {
      answer: (request: string) => new Response(crash(request), { headers }),
      call: "change",
      isChange: true,
      what: "a change",
    },
    {
      answer: () => new Response(null, pageWith("InternalServerError")),
      call: "signOut",
      isChange: true,
      what: "a change of the session",
    },
  ] as const)("is reported with the ID of its request: $what", (example) =>
    Effect.gen(function* () {
      const reported = yield* reportedAfter(calls[example.call], (request) =>
        example.answer(textOf(request))
      );

      const { isChange = false } = example;

      assert.deepStrictEqual(reported, [
        ServerErrorSchema.make({ isChange, requestId }),
      ]);
    })
  );

  it.effect.each([
    {
      answer: (request: string) => new Response(refusal(request), { headers }),
      call: "louver",
      what: "the server refused it",
    },
    {
      answer: () => new Response(null, pageWith("PayloadTooLarge")),
      call: "louver",
      what: "it was too large",
    },
    {
      answer: () =>
        new Response(null, { status: HttpStatus.fromLiteral("BadGateway") }),
      call: "louver",
      what: "a proxy answered it",
    },
    {
      answer: () =>
        new Response(null, {
          headers: { "x-request-id": "7f3a1c0e9b2d4f6885aa01c3d4e5f607" },
          status: HttpStatus.fromLiteral("BadGateway"),
        }),
      call: "louver",
      what: "a proxy answered it with an ID of its own",
    },
    {
      answer: () => new Response(halfAnswer(), { headers }),
      call: "louver",
      what: "the answer stopped in the middle",
    },
    {
      answer: () => new Response(null, pageWith("BadRequest")),
      call: "auth",
      what: "the server refused it",
    },
    {
      answer: (request: string) => new Response(crash(request), { headers }),
      call: "live",
      what: "it starts again by itself",
    },
  ] as const)("is not reported after a call to $call when $what", (example) =>
    Effect.gen(function* () {
      const reported = yield* reportedAfter(calls[example.call], (request) =>
        example.answer(textOf(request))
      );

      assert.deepStrictEqual(reported, []);
    })
  );

  it.effect("has its own ID when several calls run at once", () =>
    Effect.gen(function* () {
      const context = yield* Effect.context();

      const reported = yield* reportedAfter(both, (request) => {
        const text = textOf(request);
        const isSlow = Str.includes("environments.list")(text);

        const body = Stream.make(crash(text)).pipe(
          Stream.encodeText,
          Stream.onStart(Effect.sleep(isSlow ? "5 seconds" : "1 second")),
          Stream.toReadableStreamWith(context)
        );

        return new Response(body, {
          headers: { "x-request-id": isSlow ? slowId : requestId },
        });
      });

      assert.deepStrictEqual(
        Arr.map(reported, ({ requestId: id }) => id),
        [requestId, slowId]
      );
    })
  );
});
