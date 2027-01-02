import * as Schema from "effect/Schema";

import { ProjectIdSchema } from "#contracts/id.ts";
import { ListPageSchema } from "#contracts/list/answer.ts";
import { SearchQuestionSchema } from "#contracts/list/question.ts";
import { KnownAttributeSchema } from "#contracts/sdk/known-attributes.ts";

/** A search in the attributes of a project. */
export const AttributesQuestionSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  query: SearchQuestionSchema.fields.query,
});

/** An attribute of a project, with who told Louver about it. */
export const ListedAttributeSchema = Schema.Struct({
  ...KnownAttributeSchema.fields,
  sources: Schema.Array(Schema.Literals(["app", "person"])),
});

/** The first attributes of a project, sorted by kind and name. */
export const AttributesPageSchema = Schema.TaggedStruct("Page", {
  ...ListPageSchema.fields,
  rows: Schema.Array(ListedAttributeSchema),
  /** It names the state of the project. */
  version: Schema.String,
});
