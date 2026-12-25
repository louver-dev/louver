import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { CommandFailed } from "../fail.ts";
import { sdkKey } from "../sdk-key.ts";
import { setup } from "../setup.ts";
import { failureOf, owner, password } from "./setup/first-user.ts";
import { Platform } from "./setup/repository.ts";

const code = "code-from-the-log";

const Call = Schema.fromJsonString(
  Schema.Struct({ id: Schema.Finite, tag: Schema.String })
);

const exitOf = (id: number, exit: string) =>
  HttpServerResponse.text(`{"_tag":"Exit","requestId":${id},"exit":${exit}}\n`);

const alreadySetUp =
  '{"_tag":"Failure","cause":[{"_tag":"Fail","error":{"_tag":"AlreadySetUp"}}]}';

const serverWithoutUser = (
  answer: (id: number) => HttpServerResponse.HttpServerResponse
) =>
  HttpRouter.serve(
    Layer.mergeAll(
      HttpRouter.add(
        "GET",
        "/.well-known/oauth-protected-resource/louver/mcp",
        Effect.map(HttpServerRequest.HttpServerRequest, ({ headers }) =>
          HttpServerResponse.jsonUnsafe({
            resource: `http://${headers["host"]}/louver/mcp`,
          })
        )
      ),
      HttpRouter.add(
        "POST",
        "/louver/auth/sign-in/email",
        HttpServerResponse.empty({ status: 200 })
      ),
      HttpRouter.add(
        "POST",
        "/louver/rpc",
        Effect.gen(function* () {
          const { text } = yield* HttpServerRequest.HttpServerRequest;
          const { id, tag } = yield* Schema.decodeEffect(Call)(yield* text);

          return tag === "setup.isDone"
            ? exitOf(id, '{"_tag":"Success","value":false}')
            : answer(id);
        })
      )
    ),
    { disableListenLog: true, disableLogger: true }
  ).pipe(Layer.provideMerge(Layer.merge(NodeHttpServer.layerTest, Platform)));

const url = HttpServer.addressFormattedWith((address) =>
  Effect.succeed(`http://localhost:${new URL(address).port}`)
);

const failSetup = (address: string) =>
  failureOf(setup, {
    answers: [owner.name, owner.email, Redacted.value(password), code],
    url: address,
  });

const failSdkKey = (address: string) =>
  failureOf(sdkKey, {
    answers: [owner.email, Redacted.value(password)],
    url: address,
  });

it.live.each([
  { body: "502 Bad Gateway", fail: failSetup, name: "setup" },
  { body: '{"error":"no"}', fail: failSetup, name: "setup" },
  { body: "", fail: failSetup, name: "setup" },
  { body: "", fail: failSdkKey, name: "sdk-key" },
])(
  "$name does not print the password or the code after the answer `$body`",
  ({ body, fail }) =>
    Effect.gen(function* () {
      const { failure, output } = yield* Effect.flatMap(url, fail);

      assert.notInclude(output, Redacted.value(password));

      assert.notInclude(output, code);

      assert.include(output, "did not answer like a Louver server");

      assert.instanceOf(failure, CommandFailed);
    }).pipe(
      Effect.provide(serverWithoutUser(() => HttpServerResponse.text(body)))
    )
);

it.live("setup explains that somebody else created the first user", () =>
  Effect.gen(function* () {
    const { failure, output } = yield* Effect.flatMap(url, failSetup);

    assert.include(output, "already has a user");

    assert.instanceOf(failure, CommandFailed);
  }).pipe(Effect.provide(serverWithoutUser((id) => exitOf(id, alreadySetUp))))
);
