import type { ProjectNotFound } from "@louver/contracts/project/project";
import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as TestQuery from "effect/ui/testing/TestQuery";
import * as UiRpc from "effect/ui/UiRpc";

import { followVersion } from "#dashboard/api/follow-version.ts";
import { LiveClient } from "#dashboard/api/services/live-client.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";

import { kiosk } from "./kiosk.ts";

const project = { projectId: kiosk.id };

export const lost = new UiRpc.UiRpcError({ kind: "DecodeError" });

/** A page that can follow the version of a project over `connection`. */
export const pageOf = (
  connection: Parameters<
    typeof followVersion<ProjectNotFound | Unauthorized>
  >[0]
) =>
  WatchVersion.layer.pipe(
    Layer.provide(
      Layer.succeed(LiveClient, {
        followVersion: () => followVersion(connection),
      })
    ),
    Layer.provideMerge(TestQuery.layer())
  );

/** Lets time pass, and then everything happen that waits for it. */
export const pass = (duration: Duration.Input) =>
  TestClock.adjust(duration).pipe(
    Effect.andThen(Effect.repeat(TestClock.adjust("1 millis"), { times: 5 }))
  );

/** Opens a page that shows the version of the project. */
export const open = WatchVersion.changes(project).pipe(
  Stream.runDrain,
  Effect.forkScoped,
  Effect.andThen(pass(0))
);

/** What the page shows now. */
export const shownVersion = WatchVersion.peek(project);
