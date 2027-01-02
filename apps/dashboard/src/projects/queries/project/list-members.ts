import {
  MemberPageSchema,
  MembersQuestionSchema,
} from "@louver/contracts/list/users/members";
import { UserRpcs } from "@louver/rpc/users";
import * as Query from "effect/ui/Query";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { pagedQuery } from "#dashboard/projects/queries/paged/answer.ts";

const { definition, fetcher } = pagedQuery({
  answer: MemberPageSchema,
  client: LouverClient,
  group: UserRpcs,
  question: MembersQuestionSchema,
  tag: "users.ofProject",
});

/** The first `rows` of the people who can open a project, with their roles. */
export class ListMembers extends Query.Service<ListMembers>()(
  "projects/ListMembers",
  definition
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    fetcher(this)
  );
}

/** The first people who can open a project, the `question` that they answer, and how many rows the page `asked` for. */
export const ShownMembersSchema = definition.success;
