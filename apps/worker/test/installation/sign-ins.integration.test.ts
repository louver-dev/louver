import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Redacted from "effect/Redacted";

import { owner, password, setUpOwner, startApp } from "#test/setup/app.ts";

const ok = HttpStatus.fromLiteral("Ok");
const signIns = 10;

it.layer(NodeHttpClient.layerUndici)((test) => {
  test.effect("a page opens while other people wait to sign in", () =>
    Effect.gen(function* () {
      const app = yield* startApp();
      const { client } = yield* setUpOwner(app);
      const http = yield* HttpClient.HttpClient;
      const firstAnswer = yield* Deferred.make();
      const answers: string[] = [];

      const signInFrom = (address: string) =>
        HttpClientRequest.post(`${app.href}louver/auth/sign-in/email`).pipe(
          HttpClientRequest.setHeaders({
            origin: app.origin,
            "x-real-ip": address,
          }),
          HttpClientRequest.bodyJsonUnsafe({
            email: owner.email,
            password: Redacted.value(password),
          }),
          http.execute,
          Effect.tap(() => {
            answers.push("sign-in");

            return Deferred.succeed(firstAnswer, undefined);
          }),
          Effect.map(({ status }) => status)
        );

      const openPage = Deferred.await(firstAnswer).pipe(
        Effect.andThen(client.get("/profile")),
        Effect.tap(({ text }) => text),
        Effect.map(({ status }) => {
          answers.push("page");

          return status;
        })
      );

      const statuses = yield* Effect.all(
        [
          openPage,
          ...Arr.makeBy(signIns, (index) => signInFrom(`192.0.2.${index + 2}`)),
        ],
        { concurrency: "unbounded" }
      );

      assert.deepStrictEqual(new Set(statuses), new Set([ok]));

      assert.isAtMost(answers.indexOf("page"), 2);
    })
  );
});
