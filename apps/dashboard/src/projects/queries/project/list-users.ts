import { SearchQuestionSchema } from "@louver/contracts/list/question";
import { UserPageSchema } from "@louver/contracts/list/users/answer";
import { UserRpcs } from "@louver/rpc/users";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import type { LouverClient } from "#dashboard/api/services/louver-client.ts";
import {
  askForRows,
  pagedQuery,
} from "#dashboard/projects/queries/paged/answer.ts";

const { error } = UiRpc.schemas({ group: UserRpcs, tag: "users.page" });

const definition = pagedQuery({
  error,
  answer: UserPageSchema,
  question: SearchQuestionSchema,
});

/** The first rows of the list of all users, the `question` that they answer, and how many rows the page `asked` for. */
export const ShownUsersSchema = definition.success;

/** The first `rows` of the list of all users, with their roles. Only owners can ask for it. */
export class ListUsers extends Query.Service<ListUsers>()(
  "people/ListUsers",
  definition
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    askForRows(
      (asked) => ListUsers.peek(asked),
      (client, request) => client["users.page"](request)
    )
  );
}
