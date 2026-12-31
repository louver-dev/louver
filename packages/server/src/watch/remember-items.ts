import type { ProjectId } from "@louver/contracts/id";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Arr from "effect/Array";
import * as Cache from "effect/Cache";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as HashMap from "effect/HashMap";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";

import { projectVersionReader } from "./project-version.ts";
import { shareReads } from "./share-reads.ts";

/** What is in the projects that somebody looks at. */
export interface ItemMemory<Item, E> {
  /** Reads what is in the project now, and the version of the project. The items are never older than this version. As long as nothing in them changes, they are the same array, and an item that did not change is the same object. Callers at the same time share one read. */
  readonly latest: (
    projectId: ProjectId
  ) => Effect.Effect<
    { readonly items: readonly Item[]; readonly version: string },
    E | EffectDrizzleQueryError
  >;
}

interface Remembered<Item, Revisions> {
  readonly items: readonly Item[];
  readonly revisions: Revisions;
  readonly version: string;
}

const rememberedProjects = 32;

const keepEqual = <Item extends { readonly id: string }>(
  known: readonly Item[],
  found: readonly Item[]
) => {
  const knownById = HashMap.fromIterable(
    Arr.map(known, (item) => [item.id, item] as const)
  );

  const items = Arr.map(found, (item) =>
    HashMap.get(knownById, item.id).pipe(
      Option.filter(Equal.equals(item)),
      Option.getOrElse(() => item)
    )
  );

  return known.length === items.length &&
    Arr.every(known, (item, index) => item === items[index])
    ? known
    : items;
};

/** Reads what is in a project, such as its flags, and remembers it until somebody changes the project. `read` also gets the `revisions` that it returned last for the project. */
export const rememberItems = Effect.fnUntraced(function* <
  Item extends { readonly id: string },
  Revisions,
  E extends { readonly _tag: string },
>(
  read: (
    projectId: ProjectId,
    revisions: Revisions | undefined
  ) => Effect.Effect<
    { readonly items: readonly Item[]; readonly revisions: Revisions },
    E | EffectDrizzleQueryError
  >
) {
  const projectVersion = yield* projectVersionReader;

  const readLatest = Effect.fnUntraced(function* (
    projectId: ProjectId,
    memory: Ref.Ref<Option.Option<Remembered<Item, Revisions>>>
  ) {
    const version = yield* projectVersion(projectId);
    const last = yield* Ref.get(memory);

    if (Option.isSome(last) && last.value.version === version) {
      return { items: last.value.items, version };
    }

    const known = Option.getOrUndefined(last);
    const found = yield* read(projectId, known?.revisions);
    const items = keepEqual(known?.items ?? [], found.items);

    yield* Ref.set(
      memory,
      Option.some({ items, version, revisions: found.revisions })
    );

    return { items, version };
  });

  const remembered = yield* Cache.make({
    capacity: rememberedProjects,
    lookup: (projectId: ProjectId) =>
      Ref.make(Option.none<Remembered<Item, Revisions>>()).pipe(
        Effect.flatMap((memory) => shareReads(readLatest(projectId, memory)))
      ),
  });

  return {
    latest: (projectId) =>
      remembered.pipe(
        Cache.get(projectId),
        Effect.flatMap(({ latest }) => latest)
      ),
  } satisfies ItemMemory<Item, E | ProjectNotFound>;
});
