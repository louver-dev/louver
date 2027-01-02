import {
  AccessQuestionSchema,
  AssistantRowSchema,
  TokenRowSchema,
} from "@louver/contracts/list/access/answer";
import { ListPageSchema } from "@louver/contracts/list/answer";
import { UserRpcs } from "@louver/rpc/users";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Query from "effect/ui/Query";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { pagedQuery } from "#dashboard/projects/queries/paged/answer.ts";

/** What acts for a user without a password: an assistant, or a program with an access token. */
export const AccessKindSchema = Schema.Literals(["assistants", "tokens"]);

const shared = {
  answer: Schema.TaggedStruct("Page", {
    ...ListPageSchema.fields,
    rows: Schema.Array(Schema.Union([AssistantRowSchema, TokenRowSchema])),
  }),
  client: LouverClient,
  group: UserRpcs,
  question: Schema.Struct({
    ...AccessQuestionSchema.fields,
    kind: AccessKindSchema,
  }),
};

const assistants = pagedQuery({ ...shared, tag: "assistants.page" });
const tokens = pagedQuery({ ...shared, tag: "accessTokens.page" });

/** The first `rows` of the assistants or the access tokens of the signed-in user, the oldest first. Nobody can read the secrets of the tokens again. */
export class ListAccess extends Query.Service<ListAccess>()(
  "projects/ListAccess",
  { ...tokens.definition, staleTime: "10 seconds" }
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    Effect.zipWith(
      assistants.fetcher(this),
      tokens.fetcher(this),
      (askForAssistants, askForTokens) =>
        (asked: typeof tokens.definition.args.Type) =>
          asked.question.kind === "assistants"
            ? askForAssistants(asked)
            : askForTokens(asked)
    )
  );
}

/** The first assistants or tokens of the signed-in user, the `question` that they answer, and how many rows the page `asked` for. */
export const ShownAccessSchema = tokens.definition.success;
