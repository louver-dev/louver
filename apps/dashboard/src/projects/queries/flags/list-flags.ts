import { FlagPageSchema } from "@louver/contracts/flag/list/answer";
import { FlagQuestionSchema } from "@louver/contracts/flag/list/question";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import type { LouverClient } from "#dashboard/api/services/louver-client.ts";
import {
  askForRows,
  pagedQuery,
} from "#dashboard/projects/queries/paged/answer.ts";
import { FindUses } from "#dashboard/projects/queries/segments/find-uses.ts";
import { GetSegment } from "#dashboard/projects/queries/segments/get-segment.ts";
import { ListSegments } from "#dashboard/projects/queries/segments/list-segments.ts";

import { FindFlags } from "./find-flags.ts";
import { FindOptions } from "./find-options.ts";
import { GetFlag } from "./get-flag.ts";

const { error } = UiRpc.schemas({ group: ManagementRpcs, tag: "flags.page" });

const definition = pagedQuery({
  error,
  answer: FlagPageSchema,
  question: FlagQuestionSchema,
});

/** The first rows of a flag list, the `question` that they answer, and how many rows the page `asked` for. */
export const ShownFlagsSchema = definition.success;

/** The first `rows` of a flag list. `KeptCurrent` says when to load it again. */
export class ListFlags extends Query.Service<ListFlags>()(
  "flags/ListFlags",
  definition
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    askForRows(
      (asked) => ListFlags.peek(asked),
      (client, request) => client["flags.page"](request)
    )
  );
}

/** Everything that shows flags or how many there are, for the `invalidates` of a command that changes flags or the names of people. */
export const staleFlags = () => [
  FindFlags,
  FindOptions,
  FindUses,
  GetFlag,
  GetSegment,
  ListFlags,
  ListSegments,
];
