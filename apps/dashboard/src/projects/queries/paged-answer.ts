import { RowCountSchema, SamePageSchema } from "@louver/contracts/list/answer";
import * as Effect from "effect/Effect";
import type * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import type * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { askAgain } from "#dashboard/api/ask-again.ts";
import type { AgainAnswer } from "#dashboard/api/ask-again.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";

const isSame = Schema.is(SamePageSchema);

/** What a query for the first `rows` of a list needs, besides its name. A page keeps the `answer` of the server, the `question` that it answers, and how many rows it `asked` for. */
export const pagedQuery = <
  Question extends Schema.Top,
  Fields extends Schema.Struct.Fields,
  Failure extends Schema.Top,
>({
  answer: { fields },
  error,
  question,
}: {
  readonly answer: Schema.Struct<Fields>;
  readonly error: Failure;
  readonly question: Question;
}) => ({
  error,
  args: Schema.revealCodec(Schema.Struct({ question, rows: RowCountSchema })),
  success: Schema.revealCodec(
    Schema.Struct({
      ...Struct.omit(fields, ["_tag"]),
      asked: RowCountSchema,
      question,
    })
  ),
  staleTime: "1 minute" as const,
});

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
  (answer: Page | typeof SamePageSchema.Type) =>
    isSame(answer) ? answer : { ...answer, asked: rows, question };

/**
 * Makes the fetcher of a query for the first rows of a list. `held` reads what the page has already,
 * and `ask` sends the question. An answer keeps which `question` it answers, and how many rows the
 * page `asked` for.
 */
export const askForRows = <
  Held extends AgainAnswer,
  Page extends { readonly _tag: "Page" },
  Question extends object,
  E,
  E2,
>(
  held: (
    asked: Asked<Question>
  ) => Effect.Effect<AsyncResult.AsyncResult<Held, E2>, never, Query.Cache>,
  ask: (
    client: Effect.Success<typeof LouverClient>,
    request: Question & { readonly known?: string; readonly rows: number }
  ) => Effect.Effect<Page | typeof SamePageSchema.Type, E>
) =>
  Effect.map(
    LouverClient,
    (client) => (asked: Asked<Question>) =>
      askAgain(held(asked), (known) =>
        UiRpc.wrap(
          ask(client, { ...asked.question, ...known, rows: asked.rows })
        ).pipe(Effect.map(answerTo(asked)))
      )
  );
