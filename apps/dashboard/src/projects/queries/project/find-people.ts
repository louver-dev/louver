import {
  PeoplePageSchema,
  PeopleQuestionSchema,
} from "@louver/contracts/list/users/people";
import { UserRpcs } from "@louver/rpc/users";
import * as Query from "effect/ui/Query";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { pagedQuery } from "#dashboard/projects/queries/paged/answer.ts";

const { definition, fetcher } = pagedQuery({
  answer: PeoplePageSchema,
  client: LouverClient,
  group: UserRpcs,
  question: PeopleQuestionSchema,
  tag: "users.find",
});

/** The first `rows` of the people who fit a search. Its purpose decides who can be found. */
export class FindPeople extends Query.Service<FindPeople>()(
  "people/FindPeople",
  definition
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    fetcher(this)
  );
}
