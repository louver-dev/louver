import type { ProjectId } from "@louver/contracts/id";
import { LiveRpcs } from "@louver/rpc/live";
import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import type * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LiveClient } from "#dashboard/api/services/live-client.ts";

import type { Known } from "./known-items.ts";
import type { ListQuestion } from "./live-server.ts";
import type { LiveNews } from "./share-connections.ts";

const { args, error } = UiRpc.schemas({
  group: LiveRpcs,
  tag: "live.snapshot",
});

/** The options of a `Query.StreamService` that `followPart` keeps current. Read its result with `liveItems`. */
export const liveQuery = <Item extends Schema.Top>(item: Item) => ({
  error,
  args: { projectId: args.fields.projectId },
  success: Schema.Struct({
    items: Schema.Array(item),
    version: Schema.optional(Schema.String),
  }),
});

/** Keeps the result of a live query current. `apply` puts an event into the items that the page has, and `peek` is the one of the query. */
export const followPart = <Item, E>({
  apply,
  part,
  peek,
}: {
  readonly apply: (known: readonly Item[], event: LiveNews) => readonly Item[];
  readonly part: ListQuestion["part"];
  readonly peek: (project: {
    readonly projectId: ProjectId;
  }) => Effect.Effect<
    AsyncResult.AsyncResult<Known<Item>, E>,
    never,
    Query.Cache
  >;
}) => {
  const next = (known: Known<Item>, event: LiveNews) => {
    const { version } = event;
    const now = { items: apply(known.items, event), version };

    return [now, [now]] as const;
  };

  const nothing: Known<Item> = { items: [] };

  return Effect.map(LiveClient, ({ followList }) =>
    Effect.fnUntraced(function* (project: Parameters<typeof peek>[0]) {
      const result = yield* peek(project);

      const known = AsyncResult.getOrElse(result, () => nothing);

      return followList({ ...project, part, version: known.version }).pipe(
        Stream.mapAccum(() => known, next)
      );
    }, Stream.unwrap)
  );
};
