import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { ProjectIdSchema } from "#contracts/id.ts";
import { ListPageSchema } from "#contracts/list/answer.ts";
import { SearchQuestionSchema } from "#contracts/list/question.ts";
import { ProjectSchema } from "#contracts/project/project.ts";

/** How many projects can come `first`. */
export const mostFirst = 200;

/** A search in the projects that somebody can see. */
export const ProjectsQuestionSchema = Schema.Struct({
  ...Struct.pick(SearchQuestionSchema.fields, ["query"]),
  /** These projects come before the others while the person looks for nothing. */
  first: Schema.Array(ProjectIdSchema)
    .check(Schema.isMaxLength(mostFirst))
    .pipe(Schema.optionalKey),
});

/** The first projects that somebody can see. */
export const ProjectsPageSchema = Schema.TaggedStruct("Page", {
  ...ListPageSchema.fields,
  rows: Schema.Array(ProjectSchema),
});

/** The project with a key. It is missing if there is none, and also if the person cannot see it. */
export const ProjectByKeySchema = Schema.Struct({
  project: Schema.OptionFromOptionalKey(ProjectSchema),
});
