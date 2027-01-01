import { SameSchema } from "@louver/contracts/list/answer";
import { ProjectsPageSchema } from "@louver/contracts/list/projects/answer";
import type { ProjectsQuestionSchema } from "@louver/contracts/list/projects/answer";
import { projectsPageOf } from "@louver/contracts/list/projects/page";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { Projects } from "#server/project/projects.ts";
import { digestMaker } from "#server/watch/digest.ts";

const ShownSchema = Schema.Struct(
  Struct.omit(ProjectsPageSchema.fields, ["_tag", "digest"])
);

/** Searches in the projects that the caller can see. */
export class ProjectList extends Context.Service<
  ProjectList,
  {
    /** The first `rows` of the projects that fit the search, the oldest first. Pass the digest of the page that you have as `known`, and you get `Same` if it is still right. */
    readonly page: (
      question: typeof ProjectsQuestionSchema.Type & {
        readonly known?: string;
        readonly rows: number;
      }
    ) => Effect.Effect<typeof ProjectsPageSchema.Type | typeof SameSchema.Type>;
  }
>()("@louver/server/project-list/project-list/ProjectList") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const projects = yield* Projects;
      const makeDigest = yield* digestMaker;
      const digestOf = makeDigest(ShownSchema);

      return ProjectList.of({
        page: Effect.fn("ProjectList.page")(function* ({ known, ...question }) {
          const all = yield* projects.list;
          const shown = projectsPageOf(all, question);
          const digest = yield* digestOf(shown);

          return digest === known
            ? SameSchema.make({})
            : ProjectsPageSchema.make({ ...shown, digest });
        }),
      });
    })
  ).pipe(Layer.provide([Digest.layerWebCrypto, Projects.layer]));
}
