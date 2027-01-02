import { RowCountSchema, SameSchema } from "@louver/contracts/list/answer";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import type * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcClientError from "effect/rpc/RpcClientError";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import type * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { askAgain } from "#dashboard/api/ask-again.ts";
import type { AgainAnswer, Same } from "#dashboard/api/ask-again.ts";

const isSame = Schema.is(SameSchema);

/** The first `rows` of the list that answers the `question`. */
export interface Asked<Question> {
  readonly question: Question;
  readonly rows: number;
}

const answerTo =
  <Page extends { readonly _tag: "Page" }, Question>({
    question,
    rows,
  }: Asked<Question>) =>
  (answer: Page | Same) =>
    isSame(answer) ? answer : { ...answer, asked: rows, question };

const askForRows =
  <
    Held extends AgainAnswer,
    Page extends { readonly _tag: "Page" },
    Question extends object,
    E,
    E2,
  >(
    query: {
      readonly peek: (
        asked: Asked<Question>
      ) => Effect.Effect<AsyncResult.AsyncResult<Held, E2>, never, Query.Cache>;
    },
    ask: (
      request: Question & { readonly known?: string; readonly rows: number }
    ) => Effect.Effect<Page | Same, E>
  ) =>
  (asked: Asked<Question>) =>
    askAgain(query.peek(asked), (known) =>
      UiRpc.wrap(ask({ ...asked.question, ...known, rows: asked.rows })).pipe(
        Effect.map(answerTo(asked))
      )
    );

/**
 * Makes a query for the first `rows` of a list, for the rpc with the `tag`.
 *
 * `definition` is what `Query.Service` needs besides a name. A page keeps the `answer` of the
 * server, the `question` that it answers, and how many rows it `asked` for. `fetcher` makes the
 * fetcher of such a query. It tells the server what the query has already.
 */
export const pagedQuery = <
  Question extends object,
  Encoded,
  Page extends AgainAnswer & { readonly _tag: "Page" },
  Fields extends Schema.Struct.Fields,
  Rpcs extends Rpc.Any,
  const Tag extends Rpcs["_tag"],
  ClientId,
>({
  answer,
  client,
  group,
  question,
  tag,
}: {
  readonly answer: Schema.Struct<Fields> & { readonly Type: Page };
  readonly client: Context.Key<
    ClientId,
    {
      readonly [Name in NoInfer<Tag>]: (
        request: NoInfer<Question> & {
          readonly known?: string;
          readonly rows: number;
        }
      ) => Effect.Effect<
        NoInfer<Page> | Same,
        UiRpc.Error<Rpc.ExtractTag<Rpcs, Name>> | RpcClientError.RpcClientError
      >;
    }
  >;
  readonly group: RpcGroup.RpcGroup<Rpcs>;
  readonly question: Schema.Codec<Question, Encoded>;
  readonly tag: Tag;
}) => ({
  definition: {
    args: Schema.revealCodec(Schema.Struct({ question, rows: RowCountSchema })),
    success: Schema.revealCodec(
      Schema.Struct({
        ...Struct.omit(answer.fields, ["_tag"]),
        asked: RowCountSchema,
        question,
      })
    ),
    error: UiRpc.schemas({ group, tag }).error,
    staleTime: "1 minute" as const,
  },
  fetcher: <Held extends AgainAnswer, E>(query: {
    readonly peek: (
      asked: Asked<Question>
    ) => Effect.Effect<AsyncResult.AsyncResult<Held, E>, never, Query.Cache>;
  }) => Effect.map(client, (calls) => askForRows(query, calls[tag])),
});
