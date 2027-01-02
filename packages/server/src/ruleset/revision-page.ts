import type { Queries } from "@louver/db/database";
import type { SQL } from "drizzle-orm";
import { and, desc, gte, lt, lte, or, sql } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";

import type { RevisionTables } from "./current-revisions.ts";

const mostRevisions = 20;
const mostBytes = 2_097_152;
const fewestRevisions = 2;

/**
 * Reads one page of the revisions that match `saved`: the newest ones below `before`, newest first.
 * A page has at most 20 revisions and 2 MiB of configs, because the dashboard refuses an answer above
 * 16 MiB. It has 2 revisions even if they are larger, because the dashboard shows a revision only when
 * it can compare it with the one before it. The database adds up the sizes, so it returns no config
 * that is not on the page.
 */
export const revisionPage = <Config>(
  select: Queries["select"],
  revisions: RevisionTables<string, Config>["revisions"] & {
    readonly keyDeletedAt: AnySQLiteColumn<{ data: Date; notNull: false }>;
    readonly revision: AnySQLiteColumn<{ data: number; notNull: true }>;
  },
  {
    before = Number.MAX_SAFE_INTEGER,
    saved,
  }: { readonly before?: number | undefined; readonly saved: SQL | undefined }
) => {
  const { actorId, config, createdAt, keyDeletedAt, revision } = revisions;
  const isOlder = and(saved, lt(revision, before));

  const newest = select({
    bytes: sql`octet_length(cast(${config} as text))`.as("bytes"),
    revision,
  })
    .from(revisions)
    .where(isOlder)
    .orderBy(desc(revision))
    .limit(mostRevisions)
    .as("newest");

  const newestFirst = sql`over (order by ${newest.revision} desc)`;

  const counted = select({
    bytes: sql`sum(${newest.bytes}) ${newestFirst}`.as("bytes_so_far"),
    place: sql`row_number() ${newestFirst}`.as("place"),
    revision: newest.revision,
  })
    .from(newest)
    .as("counted");

  const oldest = select({ revision: sql`min(${counted.revision})` })
    .from(counted)
    .where(
      or(lte(counted.place, fewestRevisions), lte(counted.bytes, mostBytes))
    );

  return select({ actorId, config, createdAt, keyDeletedAt, revision })
    .from(revisions)
    .where(and(isOlder, gte(revision, oldest)))
    .orderBy(desc(revision));
};
