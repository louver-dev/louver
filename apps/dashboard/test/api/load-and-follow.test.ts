import { assert, describe, it } from "@effect/vitest";
import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import { ForgottenSchema } from "@louver/contracts/flag/live-parts";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestQuery from "effect/ui/testing/TestQuery";

import type { Parts } from "#dashboard/api/live-server.ts";
import { loadAndFollow } from "#dashboard/api/load-and-follow.ts";
import { followOn, lost, pass, project } from "#test/setup/live-page.ts";
import {
  allSegments,
  recordingServer,
  unchanged,
} from "#test/setup/louver/live-server.ts";

const segments = { ...project, part: "segments" } as const;

const isAskedWithVersion = ({ parts }: { readonly parts: Parts }) =>
  Arr.every(parts, ({ version }) => version !== undefined);

describe(loadAndFollow, () => {
  it.effect("loads the list whose version the server forgot", () =>
    Effect.gen(function* () {
      const { loads, server } = recordingServer();
      const { followVersion, start } = yield* followOn(server);
      const { received } = yield* start({ ...segments, version: "old" });

      const versions = yield* followVersion(project.projectId).pipe(
        Stream.toQueue({ capacity: "unbounded" })
      );

      yield* pass(0);

      const loaded = yield* Ref.get(loads);

      assert.deepStrictEqual(loaded, ["segments"]);

      const events = yield* Ref.get(received);

      assert.deepStrictEqual(events, [allSegments, unchanged]);

      const first = yield* Queue.takeN(versions, 2);

      assert.deepStrictEqual(first, [{}, { version: "first" }]);
    }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect("follows a list and the version over one connection", () =>
    Effect.gen(function* () {
      const { loads, requests, server } = recordingServer();
      const { followVersion, start } = yield* followOn(server);

      yield* start({ ...segments, version: "first segments" });

      const versions = yield* followVersion(project.projectId).pipe(
        Stream.toQueue({ capacity: "unbounded" })
      );

      yield* pass(0);

      const first = yield* Queue.takeN(versions, 2);

      assert.deepStrictEqual(first, [{}, { version: "first" }]);

      const seen = [yield* Ref.get(loads), yield* Ref.get(requests)];

      assert.deepStrictEqual(seen, [
        [],
        [
          [
            { part: "segments", version: "first segments" },
            { part: "project" },
          ],
        ],
      ]);
    }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect("loads again each time the server forgets the version", () =>
    Effect.gen(function* () {
      const { loads, server } = recordingServer();
      const isRestarted = yield* Ref.make(false);

      const { start } = yield* followOn({
        load: (question) =>
          Effect.andThen(Ref.set(isRestarted, false), server.load(question)),
        watch: (question) =>
          Ref.get(isRestarted).pipe(
            Effect.map((hasForgotten) =>
              hasForgotten && isAskedWithVersion(question)
                ? Stream.make(ForgottenSchema.make({ part: "segments" }))
                : Stream.interruptWhen(
                    server.watch(question),
                    Effect.sleep("5 minutes")
                  )
            ),
            Stream.unwrap
          ),
      });

      const { received } = yield* start({ ...segments, version: "old" });

      yield* pass(0);

      yield* Ref.set(isRestarted, true);

      yield* pass("5 minutes");

      yield* pass("1 second");

      const loaded = yield* Ref.get(loads);

      assert.deepStrictEqual(loaded, ["segments", "segments"]);

      const events = yield* Ref.get(received);

      assert.deepStrictEqual(events, [
        allSegments,
        unchanged,
        allSegments,
        unchanged,
      ]);
    }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect("gets all items over the connection from another server", () =>
    Effect.gen(function* () {
      const { requests, server } = recordingServer();

      const ofAnotherServer = LiveFlagsSchema.cases.SegmentsSnapshot.make({
        segments: [],
        version: "of another server",
      });

      const { start } = yield* followOn({
        ...server,
        load: () => Effect.succeed(ofAnotherServer),
      });

      const { received } = yield* start(segments);

      yield* pass(0);

      const events = yield* Ref.get(received);

      assert.deepStrictEqual(events, [ofAnotherServer, allSegments]);

      const asked = yield* Ref.get(requests);

      assert.deepStrictEqual(asked, [
        [{ part: "segments", version: "of another server" }],
        [{ part: "segments" }],
      ]);
    }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect.each([{ page: "stays open" }, { page: "is closed" }])(
    "keeps the version current while the segments do not load, and their page $page",
    ({ page }) =>
      Effect.gen(function* () {
        const { server } = recordingServer();

        const changed = LiveFlagsSchema.cases.ProjectChanged.make({
          version: "second",
        });

        const { followVersion, start } = yield* followOn({
          load: () => Effect.fail(lost),
          watch: (question) =>
            Stream.merge(
              server.watch(question),
              Effect.sleep("1 minute").pipe(
                Effect.as(changed),
                Stream.fromEffect
              )
            ),
        });

        const versions = yield* Ref.make(Arr.empty<object>());

        yield* followVersion(project.projectId).pipe(
          Stream.runForEach((next) => Ref.update(versions, Arr.append(next))),
          Effect.forkScoped
        );

        const { fiber } = yield* start({ ...segments, version: "old" });

        yield* pass(0);

        yield* pass("30 seconds");

        yield* page === "is closed" ? Fiber.interrupt(fiber) : Effect.void;

        yield* pass("30 seconds");

        const seen = yield* Ref.get(versions);

        assert.deepStrictEqual(seen.at(-1), { version: "second" });
      }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect("tries again to load what the server forgot", () =>
    Effect.gen(function* () {
      const { server } = recordingServer();
      const isLost = yield* Ref.make(true);

      const { start } = yield* followOn({
        ...server,
        load: (question) =>
          Ref.getAndSet(isLost, false).pipe(
            Effect.flatMap((is) =>
              is ? Effect.fail(lost) : server.load(question)
            )
          ),
      });

      const { received } = yield* start({ ...segments, version: "old" });

      yield* pass(0);

      yield* pass("1200 millis");

      const events = yield* Ref.get(received);

      assert.deepStrictEqual(events, [allSegments, unchanged]);
    }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect("does not ask for the list again after a refusal", () =>
    Effect.gen(function* () {
      const { requests, server } = recordingServer();
      const refusal = new Unauthorized();

      const { start } = yield* followOn({
        ...server,
        load: () => Effect.fail(refusal),
      });

      const { fiber } = yield* start(segments);

      const reason = yield* fiber.pipe(Fiber.join, Effect.flip);

      assert.deepStrictEqual(reason, refusal);

      const asked = yield* Ref.get(requests);

      assert.lengthOf(asked, 0);
    }).pipe(Effect.provide(TestQuery.layer()))
  );

  it.effect(
    "does not connect for a server render, which takes one element",
    () =>
      Effect.gen(function* () {
        const { loads, requests, server } = recordingServer();
        const { takeOne } = yield* followOn(server);

        yield* takeOne(segments);

        yield* pass(0);

        const loaded = yield* Ref.get(loads);
        const asked = yield* Ref.get(requests);

        assert.deepStrictEqual(
          { asked, loaded },
          { asked: [], loaded: ["segments"] }
        );
      }).pipe(Effect.provide(TestQuery.layer()))
  );
});
