import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { expectedUserHeader } from "@louver/contracts/user/expected-user";
import { EmailSchema } from "@louver/contracts/user/user";
import { checkout, named, serving } from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Fn from "effect/Function";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

import {
  openBrowser,
  owner,
  password,
  setUpOwner,
  signIn,
  startApp,
} from "#test/setup/app.ts";

type Browser = Effect.Success<ReturnType<typeof openBrowser>>;

const inviteColleague = Effect.fnUntraced(function* (
  rpc: Browser["rpc"],
  { post }: Browser
) {
  const { link, user } = yield* rpc("users.create", {
    email: EmailSchema.make("colleague@example.com"),
    name: NameSchema.make("Colleague"),
    owner: true,
  });

  yield* post("/louver/auth/reset-password", {
    newPassword: Redacted.value(password),
    token: Redacted.value(link.token),
  });

  return user;
});

it.layer(NodeHttpClient.layerUndici)((test) => {
  test.effect("rejects a page of another site", () =>
    Effect.gen(function* () {
      const { href } = yield* startApp();
      const page = yield* openBrowser(href, "https://attacker.test");
      const { status } = yield* page.post("/louver/rpc", {});

      assert.strictEqual(status, HttpStatus.fromLiteral("Forbidden"));
    })
  );

  test.effect("rejects a body of more than 1 MiB", () =>
    Effect.gen(function* () {
      const { href } = yield* startApp();
      const { post } = yield* openBrowser(href);

      const { status } = yield* post(
        "/louver/rpc",
        Str.repeat("a", 1_100_000)
      ).pipe(Effect.retry({ times: 5 }));

      assert.strictEqual(status, HttpStatus.fromLiteral("PayloadTooLarge"));
    })
  );

  test.effect("rejects more than 100 calls and logs all others", () =>
    Effect.gen(function* () {
      const { href, logs } = yield* startApp();
      const { client } = yield* openBrowser(href);

      const send = (calls: number) =>
        HttpClientRequest.post("/louver/rpc").pipe(
          HttpClientRequest.bodyText(
            Arr.join(
              Array.from(
                { length: calls },
                (_, id) =>
                  `{"_tag":"Request","headers":[],"id":"${id}","payload":null,"tag":"setup.isDone"}\n`
              ),
              ""
            )
          ),
          client.execute
        );

      const { text } = yield* send(100);
      const body = yield* text;
      const answers = Fn.pipe(body, Str.trim, Str.split("\n"));
      const log = yield* Queue.take(logs);
      const { status } = yield* send(101);

      assert.lengthOf(answers, 100);

      assert.lengthOf(Str.split(log, "setup.isDone"), 101);

      assert.strictEqual(status, HttpStatus.fromLiteral("PayloadTooLarge"));
    })
  );

  test.effect("rejects a body without a message or without a line break", () =>
    Effect.gen(function* () {
      const { href } = yield* startApp();
      const { client } = yield* openBrowser(href);

      const statuses = yield* Effect.forEach(
        ["{}\n", '{"_tag":"Eof"}'],
        (body) =>
          HttpClientRequest.post("/louver/rpc").pipe(
            HttpClientRequest.bodyText(body),
            client.execute,
            Effect.map(({ status }) => status)
          ),
        { concurrency: 1 }
      );

      const badRequest = HttpStatus.fromLiteral("BadRequest");

      assert.deepStrictEqual(statuses, [badRequest, badRequest]);
    })
  );

  test.effect("logs a call that does not exist", () =>
    Effect.gen(function* () {
      const { href, logs } = yield* startApp();
      const { client } = yield* openBrowser(href);

      yield* HttpClientRequest.post("/louver/rpc").pipe(
        HttpClientRequest.bodyText(
          '{"_tag":"Request","headers":[],"id":"1","payload":null,"tag":"nope"}\n'
        ),
        client.execute
      );

      const log = yield* Queue.take(logs);

      assert.include(log, '"failure":"UnknownTag"');

      assert.notInclude(log, "nope");
    })
  );

  test.effect(
    "tells everybody who watches the project about a saved config",
    () =>
      Effect.gen(function* () {
        const installation = yield* startApp();
        const { href, logs } = installation;
        const { rpc } = yield* setUpOwner(installation);
        const { id: projectId } = yield* rpc("projects.create", named("shop"));
        const other = yield* openBrowser(href);

        const watch = other.live("live.watch", {
          parts: [{ part: "project" }],
          projectId,
        });

        const { id: environmentId } = yield* rpc("environments.create", {
          ...named("production"),
          projectId,
        });

        const { id: flagId } = yield* rpc("flags.create", {
          ...checkout,
          projectId,
        });

        const page = yield* openBrowser(href, "https://attacker.test");
        const { status } = yield* page.post("/louver/live", {});
        const refused = yield* watch.pipe(Stream.runDrain, Effect.flip);

        yield* signIn(other);

        yield* Queue.takeAll(logs);

        const elements = yield* Stream.toQueue(watch, {
          capacity: "unbounded",
        });

        const first = yield* Queue.take(elements);

        yield* rpc("flags.saveConfig", {
          config: serving("beta"),
          expectedRevision: 0,
          environmentId,
          flagId,
          projectId,
        });

        const changed = yield* Queue.take(elements);

        const entry = yield* Queue.take(logs);

        assert.strictEqual(status, HttpStatus.fromLiteral("Forbidden"));

        assert.strictEqual(refused._tag, "Unauthorized");

        assert.deepStrictEqual(
          [first._tag, changed._tag],
          ["ProjectChanged", "ProjectChanged"]
        );

        assert.notDeepEqual(first, changed);

        assert.match(
          entry,
          /"rpcs":\[\{"outcome":"streaming","durationMs":\d+,"name":"live.watch"\}\]/u
        );
      })
  );

  test.effect("does nothing for a page that shows somebody else", () =>
    Effect.gen(function* () {
      const installation = yield* startApp();
      const browser = yield* setUpOwner(installation);
      const { live, post, rpc } = browser;
      const { id: shown } = yield* rpc("users.current", undefined);
      const { id: projectId } = yield* rpc("projects.create", named("shop"));

      const user = yield* inviteColleague(rpc, browser);

      yield* signIn(browser, user);

      const headers = { [expectedUserHeader]: shown };

      const saved = yield* rpc(
        "users.rename",
        { name: owner.name },
        { headers }
      ).pipe(Effect.flip);

      const watched = yield* live(
        "live.watch",
        { parts: [{ part: "project" }], projectId },
        { headers }
      ).pipe(Stream.runDrain, Effect.flip);

      const { status } = yield* post("/louver/auth/sign-out", {}, headers);
      const current = yield* rpc("users.current", undefined);

      assert.deepStrictEqual(
        [saved._tag, watched._tag, status],
        ["Unauthorized", "Unauthorized", HttpStatus.fromLiteral("Unauthorized")]
      );

      assert.deepStrictEqual(current, user);
    })
  );

  test.effect.each(["signs out", "signs in as somebody else"] as const)(
    "sends nothing more to a page after its person %s",
    (way) =>
      Effect.gen(function* () {
        const installation = yield* startApp();
        const { rpc } = yield* setUpOwner(installation);
        const { id: projectId } = yield* rpc("projects.create", named("shop"));
        const browser = yield* openBrowser(installation.href);
        const colleague = yield* inviteColleague(rpc, browser);

        yield* signIn(browser);

        const elements = yield* Queue.unbounded<string>();

        const watching = yield* browser
          .live("live.watch", {
            parts: [{ part: "project" }],
            projectId,
          })
          .pipe(
            Stream.runForEach(({ _tag }) => Queue.offer(elements, _tag)),
            Effect.flip,
            Effect.forkScoped
          );

        const first = yield* Queue.take(elements);

        yield* way === "signs out"
          ? browser.post("/louver/auth/sign-out", {})
          : signIn(browser, colleague);

        yield* rpc("flags.create", { ...checkout, projectId });

        const { _tag } = yield* Fiber.join(watching);
        const sentAfterwards = yield* Queue.size(elements);

        assert.strictEqual(first, "ProjectChanged");

        assert.strictEqual(_tag, "Unauthorized");

        assert.strictEqual(sentAfterwards, 0);
      })
  );
});
