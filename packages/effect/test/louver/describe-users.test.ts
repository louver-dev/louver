import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";

import { describeUsers } from "#effect/louver/describe-users.ts";
import { passSeconds, recordRequests } from "#test/setup/louver-server.ts";

const users = {
  description: {
    body: '{"user":{"seats":"number"}}',
    url: "https://louver.example.com/louver/sdk/v1/contexts",
  },
  key: "louver_server_key",
};

const oneDay = 86_400;

const passDay = passSeconds(oneDay, oneDay);

const respond = (status: Parameters<typeof HttpStatus.fromLiteral>[0]) =>
  Effect.sync(
    () => new Response(null, { status: HttpStatus.fromLiteral(status) })
  );

describe("the description of the users", () => {
  it.effect("arrives at the start and then each day, until `stop`", () =>
    Effect.gen(function* () {
      const { log, requests, services } = yield* recordRequests(() =>
        respond("NoContent")
      );

      const { start, stop } = yield* describeUsers(users).pipe(
        Effect.provide(services)
      );

      const startWithLog = start.pipe(Effect.provide(services));

      yield* startWithLog;

      yield* passSeconds(1);

      yield* startWithLog;

      yield* passDay;

      yield* stop;

      yield* passDay;

      yield* startWithLog;

      yield* passSeconds(1);

      assert.deepStrictEqual(
        Arr.map(requests, ({ at }) => at),
        [0, oneDay, 2 * oneDay + 1]
      );

      assert.deepStrictEqual(log, []);
    })
  );

  it.effect("is one line in the log until Louver accepts it", () =>
    Effect.gen(function* () {
      let answers = [
        respond("Conflict"),
        respond("Conflict"),
        respond("NoContent"),
        respond("Conflict"),
        Effect.die(new TypeError("fetch failed")),
      ];

      const { log, services } = yield* recordRequests(() =>
        Effect.suspend(() => {
          const [answer = respond("NoContent"), ...later] = answers;

          answers = later;

          return answer;
        })
      );

      const { start } = yield* describeUsers(users).pipe(
        Effect.provide(services)
      );

      yield* start.pipe(Effect.provide(services));

      yield* passSeconds(1);

      yield* passSeconds(5 * oneDay, oneDay);

      assert.lengthOf(log, 3);

      assert.include(log[1], "too many attributes");

      assert.include(log[2], "did not get the description");

      assert.notInclude(Arr.join(log, ""), users.key);

      assert.notInclude(Arr.join(log, ""), "seats");
    })
  );

  it.effect("is in the log if Louver does not answer for 30 seconds", () =>
    Effect.gen(function* () {
      const { log, services } = yield* recordRequests(() => Effect.never);

      const { start } = yield* describeUsers(users).pipe(
        Effect.provide(services)
      );

      yield* start.pipe(Effect.provide(services));

      yield* passSeconds(29);

      assert.deepStrictEqual(log, []);

      yield* passSeconds(2);

      assert.lengthOf(log, 1);

      assert.match(log[0] ?? "", /did not get the description.*30s/su);
    })
  );

  it.effect("leaves an answer that does not end, after `stop`", () =>
    Effect.gen(function* () {
      const { requests, services } = yield* recordRequests(() =>
        Effect.sync(
          () =>
            new Response(new ReadableStream(), {
              status: HttpStatus.fromLiteral("NotFound"),
            })
        )
      );

      const { start, stop } = yield* describeUsers(users).pipe(
        Effect.provide(services)
      );

      yield* start;

      yield* passSeconds(1);

      yield* stop;

      assert.isTrue(requests[0]?.request.signal.aborted);
    })
  );
});
