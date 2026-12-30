import type { ProjectId } from "@louver/contracts/id";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import type { ItemMemory, Overview } from "./remember-items.ts";
import { watchChanges } from "./watch-changes.ts";

const byId = <Item extends { readonly id: string }>(items: readonly Item[]) =>
  new Map<Item["id"], Item>(Arr.map(items, (item) => [item.id, item]));

const since = <Item extends { readonly id: string }>(
  sent: Option.Option<Overview<Item>>,
  { items, version }: Overview<Item>
) => {
  const before = byId(Option.isSome(sent) ? sent.value.items : []);
  const after = byId(items);

  return Effect.map(version, (name) => ({
    deleted: Arr.filter([...before.keys()], (id) => !after.has(id)),
    isSnapshot: Option.isNone(sent),
    items: Arr.filter(
      items,
      (item) => !Equal.equals(before.get(item.id), item)
    ),
    version: name,
  }));
};

/** Creates streams of what is in a project, such as its flags. A stream starts with the items that are different since the `version` that the caller knows, or with all items if it is unknown. Then it emits each change. */
export const watchItems = Effect.fnUntraced(function* <
  Item extends { readonly id: string },
  E extends { readonly _tag: string },
>({ latest, withVersion }: ItemMemory<Item, E>) {
  const overviews = yield* watchChanges({
    isSame: (left: Overview<Item>, right) => left === right,
    read: (projectId: ProjectId) =>
      Effect.map(latest(projectId), ({ overview }) => overview),
  });

  const known = (projectId: ProjectId, version: string | undefined) =>
    version === undefined
      ? Effect.succeed(Option.none<Overview<Item>>())
      : withVersion(projectId, version);

  return Effect.fnUntraced(function* (
    projectId: ProjectId,
    version: string | undefined
  ) {
    const before = yield* known(projectId, version);

    const isKnown = (overview: Overview<Item>) =>
      Effect.map(overview.version, (name) => name === version);

    return overviews(projectId).pipe(
      Stream.mapAccumEffect(
        () => before,
        Effect.fnUntraced(function* (sent, latestOverview) {
          const start =
            Option.isNone(sent) && (yield* isKnown(latestOverview))
              ? Option.some(latestOverview)
              : sent;

          return [
            Option.some(latestOverview),
            [yield* since(start, latestOverview)],
          ] as const;
        })
      )
    );
  }, Stream.unwrap);
});
