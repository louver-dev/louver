import { assert, describe, it } from "@effect/vitest";
import { ForgottenSchema } from "@louver/contracts/flag/live-parts";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestQuery from "effect/ui/testing/TestQuery";

import {
  followOn,
  lost,
  open,
  pageOf,
  pass,
  project,
  setVisible,
  shownSegments,
} from "#test/setup/live-page.ts";
import {
  allSegments,
  recordingServer,
  unchanged,
} from "#test/setup/louver/live-server.ts";

describe("a page whose version the server forgot", () => {
  it.effect("loads again only while it is visible", () =>
    Effect.gen(function* () {
      const { server } = recordingServer();
      const attempts = yield* Ref.make(0);
      const isBroken = yield* Ref.make(true);

      const { start } = yield* followOn({
        ...server,
        load: (question) =>
          Ref.update(attempts, Num.increment).pipe(
            Effect.andThen(Ref.get(isBroken)),
            Effect.flatMap((is) =>
              is ? Effect.fail(lost) : server.load(question)
            )
          ),
      });

      const { received } = yield* start({
        ...project,
        part: "segments",
        version: "old",
      });

      yield* pass(0);

      const beforeHiding = yield* Ref.get(attempts);

      yield* setVisible(false);

      yield* pass("1 minute");

      const whileHidden = yield* Ref.get(attempts);

      yield* Ref.set(isBroken, false);

      yield* setVisible(true);

      yield* pass(0);

      const afterwards = yield* Ref.get(attempts);
      const events = yield* Ref.get(received);

      assert.deepStrictEqual(
        { attempts: [beforeHiding, whileHidden, afterwards], events },
        { attempts: [1, 1, 2], events: [allSegments, unchanged] }
      );
    }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect("says that it may be out of date while it loads again", () => {
    const { server } = recordingServer();
    const isRestarted = Ref.makeUnsafe(false);

    return Effect.gen(function* () {
      yield* open;

      const current = yield* shownSegments;

      yield* setVisible(false);

      yield* pass(0);

      yield* Ref.set(isRestarted, true);

      yield* setVisible(true);

      yield* pass(0);

      const loading = yield* shownSegments;

      assert.deepStrictEqual([current.waiting, loading.waiting], [false, true]);
    }).pipe(
      Effect.provide(
        pageOf({
          load: (question) =>
            Ref.get(isRestarted).pipe(
              Effect.flatMap((is) =>
                is ? Effect.never : server.load(question)
              )
            ),
          watch: (question) =>
            Ref.get(isRestarted).pipe(
              Effect.map((is) =>
                is
                  ? Stream.make(ForgottenSchema.make({ part: "segments" }))
                  : server.watch(question)
              ),
              Stream.unwrap
            ),
        })
      )
    );
  });
});
