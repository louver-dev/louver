import type { ProjectId } from "@louver/contracts/id";
import { ProjectNewsSchema } from "@louver/contracts/project/live";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { requireVisible } from "#server/project/access.ts";

import { projectVersionReader } from "./project-version.ts";
import { watchChanges } from "./watch-changes.ts";

const { ProjectChanged, SignOfLife } = ProjectNewsSchema.cases;

const signsOfLife = Stream.tick("15 seconds").pipe(
  Stream.drop(1),
  Stream.as(SignOfLife.make({}))
);

/** Fails when the session of the caller is over. By default, the caller has no session that can end. */
export const CallerSession = Context.Reference<
  Effect.Effect<void, Unauthorized>
>("@louver/server/watch/live-versions/CallerSession", {
  defaultValue: () => Effect.void,
});

const requireAccess = (projectId: ProjectId) =>
  Effect.flatten(CallerSession).pipe(Effect.andThen(requireVisible(projectId)));

/** Tells pages that something in a project changed. */
export class LiveVersions extends Context.Service<
  LiveVersions,
  {
    /** Emits the version of the project at the start and after each change, and a `SignOfLife` every 15 seconds. Checks the session and the role of the caller before each element. Ends after 5 minutes. */
    readonly follow: (project: {
      readonly projectId: ProjectId;
    }) => Stream.Stream<
      typeof ProjectNewsSchema.Type,
      ProjectNotFound | Unauthorized
    >;
  }
>()("@louver/server/watch/live-versions/LiveVersions") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const versionsOf = yield* watchChanges({
        isSame: (left: string, right) => left === right,
        read: yield* projectVersionReader,
      });

      return LiveVersions.of({
        follow: ({ projectId }) =>
          versionsOf(projectId).pipe(
            Stream.map((version) => ProjectChanged.make({ version })),
            Stream.merge(signsOfLife),
            Stream.tap(() => requireAccess(projectId)),
            Stream.interruptWhen(Effect.sleep("5 minutes"))
          ),
      });
    })
  );
}
