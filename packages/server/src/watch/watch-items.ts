import { keepEqual } from "@louver/contracts/flag/live";
import type { ProjectId } from "@louver/contracts/id";
import { Database } from "@louver/db/database";
import { eq } from "drizzle-orm";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Arr from "effect/Array";
import * as Cache from "effect/Cache";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { watchChanges } from "./watch-changes.ts";

interface Overview<Item> {
  readonly items: readonly Item[];
  readonly version: string;
}

interface Remembered<Item, Revisions> {
  readonly overviews: readonly Overview<Item>[];
  readonly projectVersion?: string | undefined;
  readonly revisions?: Revisions;
}

const rememberedProjects = 32;
const rememberedVersions = 32;

const isSameList = <Item>(left: readonly Item[], right: readonly Item[]) =>
  left.length === right.length &&
  Arr.every(left, (item, index) => item === right[index]);

const byId = <Item extends { readonly id: string }>(items: readonly Item[]) =>
  new Map<Item["id"], Item>(Arr.map(items, (item) => [item.id, item]));

const since = <Item extends { readonly id: string }>(
  sent: Option.Option<Overview<Item>>,
  { items, version }: Overview<Item>
) => {
  const before = byId(Option.isSome(sent) ? sent.value.items : []);
  const after = byId(items);

  return {
    deleted: Arr.filter([...before.keys()], (id) => !after.has(id)),
    isSnapshot: Option.isNone(sent),
    items: Arr.filter(
      items,
      (item) => !Equal.equals(before.get(item.id), item)
    ),
    version,
  };
};

/** Creates streams of what is in a project, such as its flags. A stream starts with the items that are different since the `version` that the caller knows, or with all items if it is unknown. Then it emits each change. The same items always have the same version, also after a restart. */
export const watchItems = Effect.fnUntraced(function* <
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

  const remembered = yield* Cache.make({
    capacity: rememberedProjects,
    lookup: (_: ProjectId) =>
      Ref.make<Remembered<Item, Revisions>>({ overviews: [] }),
  });

  const nextOverview = Effect.fnUntraced(function* (
    last: Option.Option<Overview<Item>>,
    found: readonly Item[]
  ) {
    const items = keepEqual(Option.isSome(last) ? last.value.items : [], found);

    if (Option.isSome(last) && isSameList(last.value.items, items)) {
      return last.value;
    }

    const text = yield* Effect.orDie(encode(items));

    return {
      items,
      version: yield* digestHex(Digest.sha256, new TextEncoder().encode(text)),
    };
  });

  const readOverview = Effect.fnUntraced(function* (projectId: ProjectId) {
    const memory = yield* Cache.get(remembered, projectId);
    const known = yield* Ref.get(memory);
    const last = Arr.last(known.overviews);

    const [project] = yield* select({ version: projects.versionId })
      .from(projects)
      .where(eq(projects.id, projectId));

    if (Option.isSome(last) && project?.version === known.projectVersion) {
      return last.value;
    }

    const { items, revisions } = yield* read(projectId, known.revisions);
    const latest = yield* nextOverview(last, items);

    yield* Ref.set(memory, {
      overviews:
        Option.getOrUndefined(last) === latest
          ? known.overviews
          : Arr.takeRight([...known.overviews, latest], rememberedVersions),
      projectVersion: project?.version,
      revisions,
    });

    return latest;
  });

  const overviews = yield* watchChanges({
    isSame: (left: Overview<Item>, right) => left.version === right.version,
    read: readOverview,
  });

  return Effect.fnUntraced(function* (
    projectId: ProjectId,
    version: string | undefined
  ) {
    const memory = yield* Cache.get(remembered, projectId);
    const { overviews: known } = yield* Ref.get(memory);
    const isKnown = (overview: Overview<Item>) => overview.version === version;

    return overviews(projectId).pipe(
      Stream.mapAccum(
        () => Arr.findFirst(known, (overview) => isKnown(overview)),
        (sent, latest) => [
          Option.some(latest),
          [
            since(
              Option.orElse(sent, () => Option.liftPredicate(latest, isKnown)),
              latest
            ),
          ],
        ]
      )
    );
  }, Stream.unwrap);
});
