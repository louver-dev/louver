import {
  SdkKeysPageSchema,
  SdkKeysQuestionSchema,
} from "@louver/contracts/list/sdk-keys/answer";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Query from "effect/ui/Query";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { pagedQuery } from "#dashboard/projects/queries/paged/answer.ts";

const { definition, fetcher } = pagedQuery({
  answer: SdkKeysPageSchema,
  client: LouverClient,
  group: ManagementRpcs,
  question: SdkKeysQuestionSchema,
  tag: "sdkKeys.page",
});

/** The first `rows` of the SDK keys of an environment. Nobody can read their secrets again. */
export class ListSdkKeys extends Query.Service<ListSdkKeys>()(
  "projects/ListSdkKeys",
  definition
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    fetcher(this)
  );
}

/** The first SDK keys of an environment, the `question` that they answer, and how many rows the page `asked` for. */
export const ShownSdkKeysSchema = definition.success;
