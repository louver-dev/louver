import {
  MemberPageSchema,
  MembersQuestionSchema,
} from "@louver/contracts/list/users/members";
import { UserRpcs } from "@louver/rpc/users";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import type { LouverClient } from "#dashboard/api/services/louver-client.ts";
import {
  askForRows,
  pagedQuery,
} from "#dashboard/projects/queries/paged/answer.ts";

const { error } = UiRpc.schemas({ group: UserRpcs, tag: "users.ofProject" });

const definition = pagedQuery({
  error,
  answer: MemberPageSchema,
  question: MembersQuestionSchema,
});

/** The first people who can open a project, the `question` that they answer, and how many rows the page `asked` for. */
export const ShownMembersSchema = definition.success;

/** The first `rows` of the people who can open a project, with their roles. */
export class ListMembers extends Query.Service<ListMembers>()(
  "projects/ListMembers",
  definition
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    askForRows(
      (asked) => ListMembers.peek(asked),
      (client, request) => client["users.ofProject"](request)
    )
  );
}
