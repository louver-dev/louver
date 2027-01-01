import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Databases } from "#test/setup/databases.ts";
import { createReadmeApp } from "#test/setup/readme-app.ts";

const servers = Arr.makeBy(4, (server) =>
  Arr.makeBy(10, (flag) => `flag-${server}-${flag}`)
);

layer(Layer.merge(Databases.layer, NodeServices.layer), {
  excludeTestServices: true,
  timeout: "10 minutes",
})("The examples in the READMEs", (it) => {
  it.effect.each([
    { database: "SQLite" as const, name: "js" as const },
    { database: "PostgreSQL" as const, name: "js" as const },
    { database: "MongoDB" as const, name: "js" as const },
    { database: "SQLite" as const, name: "effect" as const },
    { database: "PostgreSQL" as const, name: "effect" as const },
    { database: "MongoDB" as const, name: "effect" as const },
  ])(
    "store all changes of several servers in $database with @louver/$name",
    ({ database, name }) =>
      Effect.gen(function* () {
        const app = yield* createReadmeApp({ database, name });
        const onFirst = yield* app.saveTwice(1);

        yield* app.start;

        yield* Effect.forEach(servers, app.turnOn, {
          concurrency: "unbounded",
        });

        const [version, ...turnedOn] = yield* app.saved;
        const onLast = yield* app.saveTwice(Number(version) + 1);

        assert.deepStrictEqual(
          [onFirst, version, onLast],
          ["false,true", "42", "false,true"]
        );

        assert.sameMembers(turnedOn, ["new-checkout", ...servers.flat()]);
      }),
    60_000
  );

  it.effect(
    "go on after PostgreSQL closed the connection of @louver/js",
    () =>
      Effect.gen(function* () {
        const { loseConnection } = yield* createReadmeApp({
          database: "PostgreSQL",
          name: "js",
        });

        const logged = yield* loseConnection;

        assert.strictEqual(
          logged,
          "terminating connection due to administrator command"
        );
      }),
    60_000
  );
});
