import {
  PeoplePageSchema,
  PeopleQuestionSchema,
} from "@louver/contracts/list/users/people";
import { UserRpcs } from "@louver/rpc/users";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import type { LouverClient } from "#dashboard/api/services/louver-client.ts";
import {
  askForRows,
  pagedQuery,
} from "#dashboard/projects/queries/paged/answer.ts";

const { error } = UiRpc.schemas({ group: UserRpcs, tag: "users.find" });

const definition = pagedQuery({
  error,
  answer: PeoplePageSchema,
  question: PeopleQuestionSchema,
});

/** The first `rows` of the people who fit a search. Its purpose decides who can be found. */
export class FindPeople extends Query.Service<FindPeople>()(
  "people/FindPeople",
  definition
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    askForRows(
      (asked) => FindPeople.peek(asked),
      (client, request) => client["users.find"](request)
    )
  );
}
