import {
  FlagPageSchema,
  RowCountSchema,
  SamePageSchema,
} from "@louver/contracts/flag/list/answer";
import { FlagQuestionSchema } from "@louver/contracts/flag/list/question";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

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
    Effect.fnUntraced(function* (args) {
      const client = yield* LouverClient;
      const held = yield* Effect.map(ListFlags.peek(args), AsyncResult.value);

      const answer = yield* UiRpc.wrap(
        client["flags.page"]({
          ...args,
          ...Option.match(held, {
            onNone: () => ({}),
            onSome: ({ digest }) => ({ known: digest }),
          }),
        })
      );

      if (isSame(answer)) {
        const shown = yield* held.pipe(Effect.fromOption, Effect.orDie);

        return { ...shown, version: answer.version };
      }

      const { rows, ...question } = args;

      return { ...answer, asked: rows, question };
    })
  );
}

/** Everything that shows flags, for the `invalidates` of a command that changes flags or the names of people. */
export const staleFlags = () => [FindFlags, FindOptions, GetFlag, ListFlags];
