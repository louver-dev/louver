import * as Schema from "effect/Schema";

import { ListPageSchema } from "#contracts/list/answer.ts";
import { SearchQuestionSchema } from "#contracts/list/question.ts";
import { EnvironmentRefSchema } from "#contracts/project/environment.ts";
import { SdkKeySchema } from "#contracts/sdk/key.ts";

/** A search in the SDK keys of an environment. */
export const SdkKeysQuestionSchema = Schema.Struct({
  ...EnvironmentRefSchema.fields,
  query: SearchQuestionSchema.fields.query,
});

/** The first SDK keys of an environment. Nobody can read their secrets again. */
export const SdkKeysPageSchema = Schema.TaggedStruct("Page", {
  ...ListPageSchema.fields,
  rows: Schema.Array(SdkKeySchema),
});
