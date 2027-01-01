import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { ListPageSchema } from "#contracts/list/answer.ts";
import { SearchQuestionSchema } from "#contracts/list/question.ts";
import { ProjectSchema } from "#contracts/project/project.ts";

/** A search in the projects that somebody can see. */
export const ProjectsQuestionSchema = SearchQuestionSchema.mapFields(
  Struct.pick(["query"])
);

/** The first projects that somebody can see. */
export const ProjectsPageSchema = Schema.TaggedStruct("Page", {
  ...ListPageSchema.fields,
  rows: Schema.Array(ProjectSchema),
});

/** The project with a key. It is missing if there is none, and also if the person cannot see it. */
export const ProjectByKeySchema = Schema.Struct({
  project: Schema.OptionFromOptionalKey(ProjectSchema),
});
