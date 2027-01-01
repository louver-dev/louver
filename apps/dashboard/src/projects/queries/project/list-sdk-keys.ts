import {
  SdkKeysPageSchema,
  SdkKeysQuestionSchema,
} from "@louver/contracts/list/sdk-keys/answer";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import type { LouverClient } from "#dashboard/api/services/louver-client.ts";
import {
  askForRows,
  pagedQuery,
} from "#dashboard/projects/queries/paged/answer.ts";

const { error } = UiRpc.schemas({ group: ManagementRpcs, tag: "sdkKeys.page" });

const definition = pagedQuery({
  error,
  answer: SdkKeysPageSchema,
  question: SdkKeysQuestionSchema,
});

/** The first SDK keys of an environment, the `question` that they answer, and how many rows the page `asked` for. */
export const ShownSdkKeysSchema = definition.success;

/** The first `rows` of the SDK keys of an environment. Nobody can read their secrets again. */
export class ListSdkKeys extends Query.Service<ListSdkKeys>()(
  "projects/ListSdkKeys",
  definition
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    askForRows(
      (asked) => ListSdkKeys.peek(asked),
      (client, request) => client["sdkKeys.page"](request)
    )
  );
}
