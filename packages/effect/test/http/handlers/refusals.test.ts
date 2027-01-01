import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Record from "effect/Record";
import * as Str from "effect/String";

import { createMemory, startServer } from "#test/setup/app.ts";
import { startBoth } from "#test/setup/both-apps.ts";
import { passSeconds } from "#test/setup/louver-server.ts";
import {
  askForFlags,
  askForRules,
  eventsOf,
  requestTo,
  sendBody,
  sendDescription,
} from "#test/setup/sdk.ts";

const oneAfterTheOther = { concurrency: 1 } as const;

const unknownKey = `louver_client_${Str.repeat(43)("a")}`;

const invalidText = new Uint8Array([
  ...new TextEncoder().encode(`{"context":{},"sdkKey":"${unknownKey}"}`),
  0xc3,
]);

const headersOf = ({ headers }: Response) =>
  Arr.filter([...headers], ([name]) => name !== "content-length");

type App = Effect.Success<typeof startBoth>[number];

describe("the answers to an SDK", () => {
  it.effect.each<{
    readonly name: string;
    readonly request: (keys: App["keys"]) => Request;
    readonly status: Parameters<typeof HttpStatus.fromLiteral>[0];
  }>([
    {
      name: "no JSON",
      request: () => sendBody("no JSON"),
      status: "BadRequest",
    },
    { name: "no SDK key", request: () => sendBody("{}"), status: "BadRequest" },
    {
      name: "half of a letter",
      request: () => sendBody(invalidText),
      status: "BadRequest",
    },
    {
      name: "no body",
      request: () => requestTo("flags", { method: "POST" }),
      status: "BadRequest",
    },
    {
      name: "a body that is too long",
      request: () => sendBody(Str.repeat(65_537)(" ")),
      status: "PayloadTooLarge",
    },
    {
      name: "a text that is no SDK key",
      request: () => askForFlags("my key"),
      status: "Unauthorized",
    },
    {
      name: "an unknown SDK key",
      request: () => askForFlags(unknownKey),
      status: "Unauthorized",
    },
    {
      name: "no SDK key for the rules",
      request: () => requestTo("rulesets"),
      status: "Unauthorized",
    },
    {
      name: "the SDK key of a browser for the rules",
      request: ({ client }) => askForRules(client),
      status: "Forbidden",
    },
    {
      name: "a description of the users, although nobody needs it here",
      request: ({ server }) => sendDescription(server),
      status: "NoContent",
    },
    {
      name: "a description of the users from a browser",
      request: ({ client }) => sendDescription(client),
      status: "Forbidden",
    },
    {
      name: "GET for a user",
      request: () => requestTo("flags"),
      status: "NotFound",
    },
    {
      name: "another address",
      request: () => requestTo("x"),
      status: "NotFound",
    },
    {
      name: "a question of a browser first",
      request: () => requestTo("flags", { method: "OPTIONS" }),
      status: "NoContent",
    },
  ])("are the same as with `@louver/js`: $name", ({ request, status }) =>
    Effect.gen(function* () {
      const apps = yield* startBoth;

      const [answer, answerOfJs] = yield* Effect.forEach(
        apps,
        Effect.fnUntraced(function* ({ handler, keys }) {
          const response = yield* handler(request(keys));

          return {
            headers: headersOf(response),
            status: response.status,
            text: yield* Effect.promise(() => response.text()),
          };
        }),
        oneAfterTheOther
      );

      assert.strictEqual(answer.status, HttpStatus.fromLiteral(status));

      assert.deepStrictEqual(answer, answerOfJs);
    })
  );

  it.effect.each([
    {
      headers: {
        "access-control-allow-origin": "*",
        "cache-control": "no-store",
        "content-type": "text/event-stream",
        "x-accel-buffering": "no",
      },
      name: "the flags",
      request: ({ client }: App["keys"]) => askForFlags(client),
    },
    {
      headers: {
        "access-control-allow-headers": "*, authorization",
        "access-control-allow-origin": "*",
      },
      name: "a question of a browser first",
      request: () => requestTo("flags", { method: "OPTIONS" }),
    },
  ])("have the headers for $name", ({ headers, request }) =>
    Effect.gen(function* () {
      const apps = yield* startBoth;

      const sent = yield* Effect.forEach(
        apps,
        Effect.fnUntraced(function* ({ handler, keys }) {
          const response = yield* handler(request(keys));

          yield* eventsOf(response).leave;

          return Record.fromEntries(response.headers);
        }),
        oneAfterTheOther
      );

      assert.deepStrictEqual(sent, [headers, headers]);
    })
  );

  it.effect("can have a body of 64 KiB, but nobody reads a longer one", () =>
    Effect.gen(function* () {
      const { database } = createMemory();
      const { handler } = yield* startServer(database);
      const part = new TextEncoder().encode(Str.repeat(1000)(" "));
      let sent = 0;

      const endless = new ReadableStream<Uint8Array<ArrayBuffer>>({
        pull: (body) => {
          sent += part.length;

          body.enqueue(part);
        },
      });

      const longest = yield* handler(
        sendBody(Str.padEnd(65_536)(`{"context":{},"sdkKey":"${unknownKey}"}`))
      );

      const tooLong = yield* handler(sendBody(endless));

      assert.deepStrictEqual(
        [longest.status, tooLong.status],
        Arr.map(["ServiceUnavailable", "PayloadTooLarge"] as const, (name) =>
          HttpStatus.fromLiteral(name)
        )
      );

      assert.isBelow(sent, 100_000);
    })
  );

  it.effect("say that the body did not arrive if the sender leaves", () =>
    Effect.gen(function* () {
      const { handler } = yield* startServer(createMemory().database);

      const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
        pull: (sender) => {
          sender.error(new Error("aborted"));
        },
      });

      const { status } = yield* handler(sendBody(body));

      assert.strictEqual(status, HttpStatus.fromLiteral("RequestTimeout"));
    })
  );

  it.effect.each([
    { how: "fails", load: Effect.fail("The database is down") },
    { how: "does not answer", load: Effect.never },
    { how: "has no flags, as in the middle of a restore", load: Effect.void },
  ])("ask an SDK to come back later if `load` $how", ({ load }) =>
    Effect.gen(function* () {
      const { database } = createMemory();
      const { handler } = yield* startServer({ ...database, load });

      const answer = yield* Effect.forkChild(handler(askForFlags(unknownKey)));

      yield* passSeconds(12);

      assert.isDefined(answer.pollUnsafe());

      const { status } = yield* Fiber.join(answer);

      assert.strictEqual(status, HttpStatus.fromLiteral("ServiceUnavailable"));
    })
  );
});
