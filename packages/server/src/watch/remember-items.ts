import { keepEqual } from "@louver/contracts/flag/live";
import type { ProjectId } from "@louver/contracts/id";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { Database } from "@louver/db/database";
import { eq } from "drizzle-orm";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Arr from "effect/Array";
import * as Cache from "effect/Cache";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";

import { shareReads } from "./share-reads.ts";

/** Everything of one kind in a project. As long as nothing changes, it is the same object. */
export interface Overview<Item> {
  readonly items: readonly Item[];
  /** Names the items. The same items always have the same version, also after a restart. */
  readonly version: Effect.Effect<string>;
}

/** What is in the projects that somebody looks at. */
export interface ItemMemory<Item, E> {
  /** Reads what is in the project now, and the version of the project. The items are never older than this version. Callers at the same time share one read. */
  readonly latest: (
    projectId: ProjectId
  ) => Effect.Effect<
    { readonly overview: Overview<Item>; readonly version: string },
    E | EffectDrizzleQueryError
  >;
  /** The overview with this `version`, if it is one of the last. */
  readonly withVersion: (
    projectId: ProjectId,
    version: string
  ) => Effect.Effect<Option.Option<Overview<Item>>>;
}

interface Remembered<Item, Revisions> {
  readonly overviews: readonly Overview<Item>[];
  readonly projectVersion?: string;
  readonly revisions?: Revisions;
}

const rememberedProjects = 32;
const rememberedVersions = 32;

const isSameList = <Item>(left: readonly Item[], right: readonly Item[]) =>
  left.length === right.length &&
  Arr.every(left, (item, index) => item === right[index]);

/** Reads what is in a project, such as its flags, and remembers it until somebody changes the project. */
export const rememberItems = Effect.fnUntraced(function* <
  Item extends { readonly id: string },
  Encoded,
  Revisions,
  E extends { readonly _tag: string },
>({
  item,
  read,
}: {
  readonly item: Schema.Codec<Item, Encoded>;
  /** Also gets the `revisions` that it returned last for the project. */
  readonly read: (
    projectId: ProjectId,
    revisions: Revisions | undefined
  ) => Effect.Effect<
    { readonly items: readonly Item[]; readonly revisions: Revisions },
    E | EffectDrizzleQueryError
  >;
}) {
  const { digestHex } = yield* Digest.Digest;
  const { select, tables } = yield* Database;
  const { projects } = tables;
  const encode = Schema.encodeEffect(Schema.fromJsonString(Schema.Array(item)));

  const versionOf = Effect.fnUntraced(function* (items: readonly Item[]) {
    const text = yield* encode(items);

    return yield* digestHex(Digest.sha256, new TextEncoder().encode(text));
  }, Effect.orDie);

  const nextOverview = Effect.fnUntraced(function* (
    last: Option.Option<Overview<Item>>,
    found: readonly Item[]
  ) {
    const items = keepEqual(Option.isSome(last) ? last.value.items : [], found);

    return Option.isSome(last) && isSameList(last.value.items, items)
      ? last.value
      : {
          items,
          version: yield* versionOf(items).pipe(
            Effect.uninterruptible,
            Effect.cached
          ),
        };
  });

  const projectVersion = Effect.fnUntraced(function* (projectId: ProjectId) {
    const [project] = yield* select({ version: projects.versionId })
      .from(projects)
      .where(eq(projects.id, projectId));

    return project?.version ?? (yield* new ProjectNotFound({ projectId }));
  });

  const readLatest = Effect.fnUntraced(function* (
    projectId: ProjectId,
    memory: Ref.Ref<Remembered<Item, Revisions>>
  ) {
    const version = yield* projectVersion(projectId);
    const known = yield* Ref.get(memory);
    const last = Arr.last(known.overviews);

    if (Option.isSome(last) && known.projectVersion === version) {
      return { overview: last.value, version };
    }

    const { items, revisions } = yield* read(projectId, known.revisions);
    const overview = yield* nextOverview(last, items);

    yield* Ref.set(memory, {
      overviews:
        Option.getOrUndefined(last) === overview
          ? known.overviews
          : Arr.takeRight([...known.overviews, overview], rememberedVersions),
      projectVersion: version,
      revisions,
    });

    return { overview, version };
  });

  const remembered = yield* Cache.make({
    capacity: rememberedProjects,
    lookup: Effect.fnUntraced(function* (projectId: ProjectId) {
      const memory = yield* Ref.make<Remembered<Item, Revisions>>({
        overviews: [],
      });

      const { latest } = yield* shareReads(readLatest(projectId, memory));

      return { latest, memory };
    }),
  });

  const items: ItemMemory<Item, E | ProjectNotFound> = {
    latest: (projectId) =>
      remembered.pipe(
        Cache.get(projectId),
        Effect.flatMap(({ latest }) => latest)
      ),

    withVersion: Effect.fnUntraced(function* (
      projectId: ProjectId,
      version: string
    ) {
      const { memory } = yield* Cache.get(remembered, projectId);
      const { overviews } = yield* Ref.get(memory);

      return yield* Effect.findFirst(Arr.reverse(overviews), (overview) =>
        Effect.map(overview.version, (known) => known === version)
      );
    }),
  };

  return items;
});
