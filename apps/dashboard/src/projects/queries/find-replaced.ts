import { FlagIdSchema, ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import type * as Query from "effect/ui/Query";

import { GetFlag } from "./flags/get-flag.ts";
import { KindSchema } from "./forget-items.ts";
import { GetSegment } from "./segments/get-segment.ts";

const RowSchema = Schema.Struct({
  id: Schema.Union([FlagIdSchema, SegmentIdSchema]),
  key: EntityKeySchema,
});

/** The rows of a list, all of one kind, each with the key that its page has now. */
export const KeyedRowsSchema = Schema.Struct({
  kind: KindSchema,
  projectId: ProjectIdSchema,
  rows: Schema.Array(RowSchema),
});

const idIn = Match.type<
  Query.Success<typeof GetFlag> | Query.Success<typeof GetSegment>
>().pipe(
  Match.tag("Flag", ({ flag }) => flag.id),
  Match.tag("Segment", ({ segment }) => segment.id),
  Match.option
);

const isReplaced = Effect.fnUntraced(function* (
  { id, key }: typeof RowSchema.Type,
  { kind, projectId }: Omit<typeof KeyedRowsSchema.Type, "rows">
) {
  const question = { key, projectId };

  const known = yield* kind === "flag"
    ? Effect.map(GetFlag.peek(question), AsyncResult.map(idIn))
    : Effect.map(GetSegment.peek(question), AsyncResult.map(idIn));

  return AsyncResult.value(known).pipe(
    Option.flatten,
    Option.exists((before) => before < id)
  );
});

/** Finds the keys of a list that belonged to something older when the tab asked for them. The ids say which one is older, because the server makes them in the order of time. */
export class FindReplaced extends Command.Service<FindReplaced>()(
  "projects/FindReplaced",
  {
    args: KeyedRowsSchema.fields,
    success: Schema.Array(EntityKeySchema),
  }
) {
  static readonly layer = this.toLayer(({ rows, ...list }) =>
    Effect.filter(rows, (row) => isReplaced(row, list), {
      concurrency: 1,
    }).pipe(Effect.map(Arr.map(({ key }) => key)))
  );
}
