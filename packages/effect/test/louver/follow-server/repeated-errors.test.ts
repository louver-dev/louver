import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";

import { connect, passSeconds } from "#test/setup/louver-server.ts";

describe("errors that come back at each new attempt", () => {
  it.effect(
    "goes on if nothing answers at the address, and the log says it once",
    () =>
      Effect.gen(function* () {
        const { log, requests } = yield* connect(() =>
          Effect.sync(
            () =>
              new Response(null, {
                status: HttpStatus.fromLiteral("NotFound"),
              })
          )
        );

        yield* passSeconds(120);

        assert.isAbove(requests.length, 5);

        assert.lengthOf(log, 1);

        assert.include(log[0], "Louver is not at this `url`");
      })
  );

  it.effect("the log has the same error again only after new flags", () =>
    Effect.gen(function* () {
      const rules = 'data: {"flags":{},"segments":{},"version":1}\n\n';
      let answers = ["", "", rules];

      const { log, requests } = yield* connect(() =>
        Effect.sync(() => {
          const [answer = "", ...later] = answers;

          answers = later;

          return new Response(answer);
        })
      );

      yield* passSeconds(30);

      assert.isAbove(requests.length, 4);

      assert.lengthOf(log, 2);

      assert.include(log[1], "Louver closed the connection");
    })
  );

  it.effect("the log has an error with the same message and a new cause", () =>
    Effect.gen(function* () {
      let reason = "connection refused";

      const { log } = yield* connect(() =>
        Effect.suspend(() =>
          Effect.die(
            new TypeError("fetch failed", { cause: new Error(reason) })
          )
        )
      );

      yield* passSeconds(20);

      reason = "certificate has expired";

      yield* passSeconds(60);

      assert.lengthOf(log, 2);

      assert.include(log[1], "certificate has expired");
    })
  );
});
