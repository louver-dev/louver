import type { ProjectId } from "@louver/contracts/id";
import { LiveRpcs } from "@louver/rpc/live";
import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import type * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LiveClient } from "./services/live-client.ts";
import type { LiveEvent, Parts } from "./share-connections.ts";

/** What a live query has loaded. */
export interface Known<Item> {
  readonly items: readonly Item[];
  readonly version?: string | undefined;
}

const { args, error } = UiRpc.schemas({ group: LiveRpcs, tag: "flags.watch" });

/** The options of a `Query.StreamService` that `followPart` keeps current. Read its result with `liveItems`. */
export const liveQuery = <Item extends Schema.Top>(item: Item) => ({
  error,
  args: { projectId: args.fields.projectId },
  success: Schema.Struct({
    items: Schema.Array(item),
    version: Schema.optional(Schema.String),
  }),
});

/** What a live query has loaded, such as the flags of a project. */
export const liveItems = <Item, E>(
  result: AsyncResult.AsyncResult<Known<Item>, E>
) => AsyncResult.map(result, ({ items }) => items);

/** Keeps the result of a live query current. `apply` puts an event into the items that the page has, and `peek` is the one of the query. */
export const followPart = <Item, E>({
  apply,
  part,
  peek,
}: {
  readonly apply: (known: readonly Item[], event: LiveEvent) => readonly Item[];
  readonly part: Parts[number]["part"];
  readonly peek: (project: {
    readonly projectId: ProjectId;
  }) => Effect.Effect<
    AsyncResult.AsyncResult<Known<Item>, E>,
    never,
    Query.Cache
  >;
}) => {
  const next = (known: Known<Item>, event: LiveEvent) => {
    const { version = known.version } = event;
    const now = { items: apply(known.items, event), version };

    return [now, [now]] as const;
  };

  const nothing: Known<Item> = { items: [] };

  return Effect.map(LiveClient, ({ follow }) =>
    Effect.fnUntraced(function* (project: Parameters<typeof peek>[0]) {
      const result = yield* peek(project);

      const known = AsyncResult.getOrElse(result, () => nothing);

      return follow({ ...project, part, version: known.version }).pipe(
        Stream.mapAccum(() => known, next)
      );
    }, Stream.unwrap)
  );
};
