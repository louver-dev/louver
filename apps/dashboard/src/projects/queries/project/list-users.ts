import { SearchQuestionSchema } from "@louver/contracts/list/question";
import { UserPageSchema } from "@louver/contracts/list/users/answer";
import { UserRpcs } from "@louver/rpc/users";
import * as Query from "effect/ui/Query";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { pagedQuery } from "#dashboard/projects/queries/paged/answer.ts";

const { definition, fetcher } = pagedQuery({
  answer: UserPageSchema,
  client: LouverClient,
  group: UserRpcs,
  question: SearchQuestionSchema,
  tag: "users.page",
});

/** The first `rows` of the list of all users, with their roles. Only owners can ask for it. */
export class ListUsers extends Query.Service<ListUsers>()(
  "people/ListUsers",
  definition
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    fetcher(this)
  );
}

/** The first rows of the list of all users, the `question` that they answer, and how many rows the page `asked` for. */
export const ShownUsersSchema = definition.success;
