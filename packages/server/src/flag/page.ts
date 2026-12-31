import type { ProjectFlagSchema } from "@louver/contracts/flag/flag";
import { plain, wordsOf } from "@louver/contracts/flag/search";
import type { ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import { ProjectNotFound } from "@louver/contracts/project/project";
import type { Description, Name } from "@louver/contracts/text";
import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { and, eq, inArray } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import { isCurrentRevision } from "#server/ruleset/current-config.ts";

const pageSize = 50;

type FlagRow = Pick<
  typeof ProjectFlagSchema.Type,
  "id" | "key" | "name" | "tags"
>;

export interface ListedFlag {
  readonly clientSide: boolean;
  /** When somebody last saved a configuration of the flag, in an environment that still exists. It is `undefined` if nobody did. */
  readonly configuredAt: Date | undefined;
  readonly createdAt: Date;
  readonly description: Description;
  readonly key: EntityKey;
  readonly maintainerId: UserId | null;
  readonly name: Name;
  /** The keys of the environments in which the flag is on. */
  readonly onIn: readonly EntityKey[];
  readonly tags: readonly string[];
}

export interface FlagPageInput {
  readonly after?: EntityKey | undefined;
  readonly projectId: ProjectId;
  readonly search?: string | undefined;
}

export interface FlagPage {
  /** The flags of this page, sorted by key. */
  readonly flags: readonly ListedFlag[];
  /** The key to pass as `after` for the next page. On the last page, it is `undefined`. */
  readonly nextAfter: EntityKey | undefined;
  /** The tags of all flags in the project, the most used first. */
  readonly tags: readonly string[];
  /** How many flags fit the search, on all pages together. */
  readonly total: number;
}

const byKey = Order.mapInput(
  Order.String,
  ({ key }: Pick<FlagRow, "key">) => key
);

const fits = (words: readonly string[]) => (flag: FlagRow) => {
  const text = plain(Arr.join([flag.key, flag.name, ...flag.tags], "\n"));

  return Arr.every(words, (word) => Str.includes(word)(text));
};

const mostUsedFirst = (tags: readonly string[]) => {
  const uses = Map.groupBy(tags, (tag) => tag);
  const usesOf = (tag: string) => uses.get(tag)?.length ?? 0;

  return Arr.sort(
    uses.keys(),
    Order.combine(
      Order.mapInput(Order.flip(Order.Number), usesOf),
      Order.String
    )
  );
};

const newestOf = (saved: readonly { readonly createdAt: Date }[]) => {
  const times = Arr.map(saved, ({ createdAt }) => createdAt);

  return Arr.isArrayNonEmpty(times) ? Arr.max(times, Order.Date) : undefined;
};

const idsOf = (page: readonly FlagRow[]) => Arr.map(page, ({ id }) => id);

/** Reads one page of the flags that have every word of a search in their key, name or tags. It does not check the role of the caller. */
export const flagPageReader = Effect.gen(function* () {
  const db = yield* Database;

  const { environments, flagConfigs, flagRevisions, flags, projects } =
    db.tables;

  const readSaved = Effect.fnUntraced(function* (page: readonly FlagRow[]) {
    const saved = yield* db
      .select({
        config: flagRevisions.config,
        createdAt: flagRevisions.createdAt,
        environment: environments.key,
        flagId: flagConfigs.flagId,
      })
      .from(flagConfigs)
      .innerJoin(environments, eq(environments.id, flagConfigs.environmentId))
      .crossJoin(flagRevisions)
      .where(
        and(
          inArray(flagConfigs.flagId, idsOf(page)),
          isCurrentRevision(db.tables)
        )
      )
      .orderBy(environments.id);

    return Map.groupBy(saved, ({ flagId }) => flagId);
  });

  return Effect.fnUntraced(function* ({
    after,
    projectId,
    search = "",
  }: FlagPageInput) {
    const rows = yield* db
      .select({
        flag: Struct.pick(flags, ["id", "key", "name", "tags"]),
      })
      .from(projects)
      .leftJoin(flags, eq(flags.projectId, projects.id))
      .where(eq(projects.id, projectId));

    if (rows.length === 0) {
      return yield* new ProjectNotFound({ projectId });
    }

    const all = Arr.flatMapNullishOr(rows, ({ flag }) => flag);
    const words = wordsOf(search);

    const found = Arr.sort(
      Arr.isArrayNonEmpty(words) ? Arr.filter(all, fits(words)) : all,
      byKey
    );

    const rest =
      after === undefined ? found : Arr.filter(found, ({ key }) => key > after);

    const page = Arr.take(rest, pageSize);
    const savedByFlag = yield* readSaved(page);

    const details = yield* db
      .select(
        Struct.pick(flags, [
          "clientSide",
          "createdAt",
          "description",
          "id",
          "key",
          "maintainerId",
          "name",
          "tags",
        ])
      )
      .from(flags)
      .where(inArray(flags.id, idsOf(page)));

    return {
      flags: Arr.map(Arr.sort(details, byKey), ({ id, ...flag }) => {
        const saved = savedByFlag.get(id) ?? [];

        return {
          ...flag,
          configuredAt: newestOf(saved),
          onIn: Arr.flatMap(saved, ({ config, environment }) =>
            config.on ? [environment] : []
          ),
        };
      }),
      nextAfter:
        rest.length > page.length
          ? Option.getOrUndefined(Arr.last(page))?.key
          : undefined,
      tags: mostUsedFirst(Arr.flatMap(all, ({ tags }) => tags)),
      total: found.length,
    } satisfies FlagPage;
  }, db.snapshot);
});
