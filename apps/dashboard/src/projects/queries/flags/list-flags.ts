import { FlagPageSchema } from "@louver/contracts/flag/list/answer";
import { FlagQuestionSchema } from "@louver/contracts/flag/list/question";
import { RowCountSchema, SamePageSchema } from "@louver/contracts/list/answer";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { askAgain } from "#dashboard/api/ask-again.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";

import { FindFlags } from "./find-flags.ts";
import { FindOptions } from "./find-options.ts";
import { GetFlag } from "./get-flag.ts";

const { error } = UiRpc.schemas({ group: ManagementRpcs, tag: "flags.page" });

const isSame = Schema.is(SamePageSchema);

/** The first rows of a flag list, the `question` that they answer, and how many rows the page `asked` for. */
export const ShownFlagsSchema = Schema.Struct({
  ...Struct.omit(FlagPageSchema.fields, ["_tag"]),
  asked: RowCountSchema,
  question: FlagQuestionSchema,
});

/**
 * The first `rows` of a flag list. It tells the server what it has already, so an answer without a
 * change is small. `KeptCurrent` says when to load it again.
 */
export class ListFlags extends Query.Service<ListFlags>()("flags/ListFlags", {
  error,
  args: { ...FlagQuestionSchema.fields, rows: RowCountSchema },
  staleTime: "1 minute",
  success: ShownFlagsSchema,
}) {
  static readonly layer = this.toLayer(
    Effect.map(LouverClient, (client) => ({ rows, ...question }) => {
      const args = { ...question, rows };

      return askAgain(ListFlags.peek(args), (known) =>
        UiRpc.wrap(client["flags.page"]({ ...args, ...known })).pipe(
          Effect.map((answer) =>
            isSame(answer)
              ? answer
              : Struct.assign(answer, { asked: rows, question })
          )
        )
      );
    })
  );
}

/** Everything that shows flags, for the `invalidates` of a command that changes flags or the names of people. */
export const staleFlags = () => [FindFlags, FindOptions, GetFlag, ListFlags];
