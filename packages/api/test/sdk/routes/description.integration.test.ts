import { assert } from "@effect/vitest";
import { pathOfRulesets } from "@louver/api/sdk";
import { RulesetUpdateSchema } from "@louver/contracts/ruleset/ruleset";
import type { SdkSecret } from "@louver/contracts/sdk/secret";
import { Database } from "@louver/db/database";
import { SdkKeys } from "@louver/server/sdk-keys";
import { onSqlite } from "@louver/server/test-databases";
import { Services, outcomeOf, serveFirst } from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

import { App, openShop, received, takeFrom } from "#test/setup/sdk-app.ts";

const withValues = (toValue: (index: number) => string) =>
  `{"user":{"plan":[${Arr.join(
    Arr.makeBy(5000, (index) => `"${toValue(index)}"`),
    ","
  )}]}}`;

const manyValues = withValues((index) => `${index}`);

const overOneMebibyte = withValues((index) =>
  Str.padStart(250, "0")(`${index}`)
);

const decodeUpdate = Schema.decodeEffect(
  Schema.fromJsonString(RulesetUpdateSchema)
);

const describeUsers = Effect.fnUntraced(function* (
  secret: SdkSecret,
  body: string
) {
  const http = yield* HttpClient.HttpClient;

  const { stream } = yield* HttpClientRequest.post(pathOfRulesets).pipe(
    HttpClientRequest.bearerToken(secret),
    HttpClientRequest.bodyText(body, "application/json"),
    HttpClient.withScope(http).execute
  );

  return yield* stream.pipe(
    Stream.decodeText(),
    Stream.splitLines,
    Stream.filter(Str.startsWith("data: ")),
    Stream.map(Str.slice("data: ".length)),
    Stream.mapEffect((data) => decodeUpdate(data)),
    received
  );
});

onSqlite(Layer.merge(Services, App), (it) => {
  it.effect("an app that describes its users gets the rules", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { attributes } = db.tables;
      const { projectId, secret } = yield* openShop("server");

      const events = yield* describeUsers(
        secret,
        '{"user":{"plan":["free","pro"]}}'
      );

      const first = yield* takeFrom(events);

      const values = yield* db
        .select()
        .from(attributes)
        .pipe(
          Effect.map(
            Arr.flatMap((row) =>
              row.projectId === projectId ? [row.value] : []
            )
          ),
          Effect.repeat({ until: Arr.isReadonlyArrayNonEmpty })
        );

      assert.property(first.flags, "checkout");

      assert.sameMembers(values, ["free", "pro"]);
    })
  );

  it.effect("the connection of such an app ends with its SDK key", () =>
    Effect.gen(function* () {
      const keys = yield* SdkKeys;
      const { inProduction, sdkKeyId, secret } = yield* openShop("server");
      const events = yield* describeUsers(secret, '{"user":{"plan":"text"}}');

      yield* takeFrom(events);

      yield* keys.delete({ ...inProduction, sdkKeyId });

      const ended = yield* outcomeOf(takeFrom(events));

      assert.strictEqual(ended, "Done");
    })
  );

  it.effect.each([
    { body: '{"user":{"seats":"integer"}}', problem: "cannot read" },
    { body: manyValues, problem: "too many attributes" },
    { body: overOneMebibyte, problem: "cannot read" },
  ])(
    "a description with the problem `$problem` still gets the rules",
    ({ body, problem }) =>
      Effect.gen(function* () {
        const { inProduction, secret } = yield* openShop("server");
        const events = yield* describeUsers(secret, body);
        const first = yield* takeFrom(events);
        const second = yield* takeFrom(events);

        yield* serveFirst(inProduction, "beta");

        const third = yield* takeFrom(events);

        assert.property(first.flags, "checkout");

        assert.include(second.problem, problem);

        assert.deepInclude(second, {
          flags: {},
          removed: { flags: [], segments: [] },
          version: first.version,
        });

        assert.isTrue(third.flags["checkout"]?.on);

        assert.notProperty(third, "problem");
      })
  );
});
