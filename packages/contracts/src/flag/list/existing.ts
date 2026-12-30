import * as Schema from "effect/Schema";

import { FlagIdSchema, ProjectIdSchema } from "../../id.ts";

const mostChecked = 10_000;

/** A question which of the flags with these `ids` a project has. It can have at most 10,000. */
export const ExistingQuestionSchema = Schema.Struct({
  ids: Schema.Array(FlagIdSchema).check(Schema.isMaxLength(mostChecked)),
  projectId: ProjectIdSchema,
});
