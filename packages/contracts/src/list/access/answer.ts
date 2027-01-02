import * as Schema from "effect/Schema";

import { ListPageSchema } from "#contracts/list/answer.ts";
import { SearchQuestionSchema } from "#contracts/list/question.ts";
import { AccessTokenSchema } from "#contracts/user/access-token.ts";
import { AssistantSchema } from "#contracts/user/assistant.ts";

import { ReachSchema } from "./reach.ts";

const inList = {
  label: Schema.String,
  reach: Schema.optionalKey(ReachSchema),
};

/** An access token in the list of its user. Its `label` is the name, with the last characters if another token has the same name. It has a `reach` if it is only for chosen projects. */
export const TokenRowSchema = Schema.Struct({
  ...AccessTokenSchema.fields,
  ...inList,
});

/** An assistant in the list of its user. Its `label` is the name, with a number if another assistant has the same name. It has a `reach` if it is only for chosen projects. */
export const AssistantRowSchema = Schema.Struct({
  ...AssistantSchema.fields,
  ...inList,
});

/** A search in the access tokens or the assistants of the signed-in user. */
export const AccessQuestionSchema = Schema.Struct({
  query: SearchQuestionSchema.fields.query,
});

/** The first access tokens of a user. Nobody can read their secrets again. */
export const TokensPageSchema = Schema.TaggedStruct("Page", {
  ...ListPageSchema.fields,
  rows: Schema.Array(TokenRowSchema),
});

/** The first assistants of a user. */
export const AssistantsPageSchema = Schema.TaggedStruct("Page", {
  ...ListPageSchema.fields,
  rows: Schema.Array(AssistantRowSchema),
});
