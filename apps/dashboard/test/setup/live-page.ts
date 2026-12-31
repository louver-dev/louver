import type { ProjectNotFound } from "@louver/contracts/project/project";
import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Arr from "effect/Array";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as Query from "effect/ui/Query";
import * as TestQuery from "effect/ui/testing/TestQuery";
import * as UiRpc from "effect/ui/UiRpc";

import type { LiveServer } from "#dashboard/api/live-server.ts";
import { loadAndFollow } from "#dashboard/api/load-and-follow.ts";
import { LiveClient } from "#dashboard/api/services/live-client.ts";
import type { LiveNews } from "#dashboard/api/share-connections.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { WatchSegments } from "#dashboard/projects/queries/segments/watch-segments.ts";

import { kiosk } from "./kiosk.ts";

export const project = { projectId: kiosk.id };

export const lost = new UiRpc.UiRpcError({ kind: "DecodeError" });

const visibility = Query.makeSignal();

export const setVisible = (isVisible: boolean) =>
  Effect.sync(() => {
    visibility.set(isVisible);
  });

/** A page that can follow the segments and the version of a project. `setVisible` shows and hides it. */
export const pageOf = (server: LiveServer<ProjectNotFound | Unauthorized>) =>
  Layer.mergeAll(WatchSegments.layer, WatchVersion.layer).pipe(
    Layer.provide(
      Layer.effect(LiveClient, loadAndFollow(server)).pipe(
        Layer.provide(Layer.succeed(Query.Visibility, visibility))
      )
    ),
    Layer.merge(TestQuery.layer())
  );

/** Lets time pass, and then everything happen that waits for it. */
export const pass = (duration: Duration.Input) =>
  TestClock.adjust(duration).pipe(
    Effect.andThen(Effect.repeat(TestClock.adjust("1 millis"), { times: 5 }))
  );

const watch = <A, E, R>(changes: Stream.Stream<A, E, R>) =>
  changes.pipe(Stream.runDrain, Effect.forkScoped, Effect.andThen(pass(0)));

/** Opens the page with the segments. */
export const open = watch(WatchSegments.changes(project));

/** What the page with the segments shows now. */
export const shownSegments = WatchSegments.peek(project);

/** Opens a page that shows a version of the project. */
export const openVersion = watch(WatchVersion.changes(project));

/** Follows parts of projects on `server`, until the test ends or somebody interrupts the `fiber`. `setVisible` shows and hides the page. `received` has what arrived. */
export const followOn = Effect.fnUntraced(function* (
  server: LiveServer<ProjectNotFound | Unauthorized>
) {
  const { followList, followVersion } = yield* loadAndFollow(server).pipe(
    Effect.provideService(Query.Visibility, visibility)
  );

  return {
    followVersion,
    start: Effect.fnUntraced(function* (
      followed: Parameters<typeof followList>[0]
    ) {
      const received = yield* Ref.make(Arr.empty<LiveNews>());

      const fiber = yield* followList(followed).pipe(
        Stream.runForEach((event) => Ref.update(received, Arr.append(event))),
        Effect.forkScoped
      );

      return { fiber, received };
    }),
    takeOne: (followed: Parameters<typeof followList>[0]) =>
      followList(followed).pipe(Stream.take(1), Stream.runDrain),
  };
});
