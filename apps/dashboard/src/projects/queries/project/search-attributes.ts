import {
  AttributesPageSchema,
  AttributesQuestionSchema,
} from "@louver/contracts/list/attributes/answer";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Query from "effect/ui/Query";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { pagedQuery } from "#dashboard/projects/queries/paged/answer.ts";

const { definition, fetcher } = pagedQuery({
  answer: AttributesPageSchema,
  client: LouverClient,
  group: ManagementRpcs,
  question: AttributesQuestionSchema,
  tag: "attributes.page",
});

/** The first `rows` of the attributes that the apps of a project describe and that people entered. */
export class SearchAttributes extends Query.Service<SearchAttributes>()(
  "projects/SearchAttributes",
  definition
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    fetcher(this)
  );
}
