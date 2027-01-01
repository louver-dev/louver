import { ProjectSchema } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Command from "effect/ui/Command";

import {
  FindProjects,
  firstProjects,
} from "#dashboard/projects/queries/projects/find-projects.ts";
import { GetProject } from "#dashboard/projects/queries/projects/get-project.ts";

const longestWait = "1 second";

/** Waits until the server has said whether a project is still there, so that its page opens at once after that. Of the first projects, the tab knows it already. After a second it ends without the answer, and the page waits for it. Only the last project counts. */
export class AskFirst extends Command.Service<AskFirst>()("projects/AskFirst", {
  args: { project: ProjectSchema },
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const first = yield* FindProjects;
      const single = yield* GetProject;

      return Effect.fnUntraced(
        function* ({ project: { id, key } }) {
          const known = yield* FindProjects.peek(firstProjects);

          const isFirst = known.pipe(
            AsyncResult.value,
            Option.exists(({ rows }) => Arr.some(rows, (row) => row.id === id))
          );

          if (!isFirst) {
            yield* GetProject.prefetch({ key });

            yield* GetProject.get({ key }).pipe(
              Effect.timeoutOption(longestWait),
              Effect.ignore
            );
          }
        },
        Effect.provideService(FindProjects, first),
        Effect.provideService(GetProject, single)
      );
    })
  );
}
