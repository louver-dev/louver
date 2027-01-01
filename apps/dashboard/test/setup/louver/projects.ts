import type { ProjectId } from "@louver/contracts/id";
import { KeyTaken } from "@louver/contracts/key";
import { ProjectsPageSchema } from "@louver/contracts/list/projects/answer";
import { projectsPageOf } from "@louver/contracts/list/projects/page";
import type { Forbidden } from "@louver/contracts/project/access";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ProjectNotFound } from "@louver/contracts/project/project";
import type { ProjectSchema } from "@louver/contracts/project/project";
import type { CurrentUser } from "@louver/rpc/current-user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";

import { bakery, kiosk } from "#test/setup/kiosk.ts";

import type { HandlersOf } from "./calls.ts";

/** The projects that the user sees: `visible` has all of them. */
export const startProjects = Effect.fnUntraced(function* (
  start: readonly (typeof ProjectSchema.Type)[],
  options: {
    /** Fails if the server refuses to change a project. */
    readonly allowed: Effect.Effect<void, Forbidden>;
    /** Whether the user sees a project. */
    readonly isInside: (
      projectId: ProjectId
    ) => Effect.Effect<boolean, never, CurrentUser>;
    /** Fails if the user does not see a project. */
    readonly requireInside: (
      projectId: ProjectId
    ) => Effect.Effect<void, ProjectNotFound, CurrentUser>;
    /** Gives a new project its environments. */
    readonly startWith: (
      projectId: ProjectId,
      environments: readonly Pick<
        typeof EnvironmentSchema.Type,
        "key" | "name"
      >[]
    ) => Effect.Effect<void>;
  }
) {
  const { allowed, isInside, requireInside, startWith } = options;
  const projects = yield* Ref.make(start);

  const visible = Effect.gen(function* () {
    const all = yield* Ref.get(projects);

    return yield* Effect.filter(all, ({ id }) => isInside(id));
  });

  const handlers = {
    "projects.byKey": Effect.fnUntraced(function* ({ key }) {
      const seen = yield* visible;

      return { project: Arr.findFirst(seen, (one) => one.key === key) };
    }),
    "projects.create": Effect.fnUntraced(function* ({
      environments,
      key,
      name,
    }) {
      if (key === kiosk.key && name !== kiosk.name) {
        return yield* new KeyTaken();
      }

      const project = key === kiosk.key ? kiosk : { ...bakery, key, name };

      yield* startWith(project.id, environments ?? []);

      yield* Ref.update(projects, Arr.append(project));

      return project;
    }),
    "projects.delete": Effect.fnUntraced(function* (gone) {
      yield* allowed;

      yield* requireInside(gone.projectId);

      const before = yield* Ref.getAndUpdate(
        projects,
        Arr.filter(({ id }) => id !== gone.projectId)
      );

      return Arr.some(before, ({ id }) => id === gone.projectId)
        ? undefined
        : yield* new ProjectNotFound(gone);
    }),
    "projects.page": Effect.fnUntraced(function* (question) {
      const seen = yield* visible;

      return ProjectsPageSchema.make({
        ...projectsPageOf(seen, question),
        digest: "",
      });
    }),
    "projects.rename": Effect.fnUntraced(function* ({ name, ...renamed }) {
      yield* allowed;

      const all = yield* Ref.updateAndGet(
        projects,
        Arr.map((project) =>
          project.id === renamed.projectId ? { ...project, name } : project
        )
      );

      return yield* Arr.findFirst(
        all,
        ({ id }) => id === renamed.projectId
      ).pipe(
        Effect.fromOption,
        Effect.mapError(() => new ProjectNotFound(renamed))
      );
    }),
  } satisfies HandlersOf<"projects">;

  return { handlers, visible };
});
