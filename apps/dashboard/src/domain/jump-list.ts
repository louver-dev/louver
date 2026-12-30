import { isSearch } from "@louver/contracts/flag/search";
import type { EntityKey } from "@louver/contracts/key";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";

import { withoutFilters } from "./filters.ts";
import { listFlags } from "./flag-list.ts";
import type { ListedFlag } from "./flag-list.ts";

const mostHits = 7;
const mostOpened = 3;
const mostRecent = 6;

/**
 * The flags that the search beside a page offers. A search finds the best ones, and `total` says
 * how many there are. Without a search they are the last `opened` ones and the last changed ones.
 *
 * `current` is the flag on the page. It comes last in a search, and never without one.
 */
export const jumpList = (
  options: Pick<
    Parameters<typeof listFlags>[0],
    "environmentId" | "flags" | "language" | "nameOf"
  > & {
    readonly current: Option.Option<EntityKey>;
    /** The keys of the opened flags, the last one first. */
    readonly opened: readonly EntityKey[];
    readonly query: string;
  }
) => {
  const { current, opened, query } = options;
  const isSearching = isSearch(query);

  const { groups } = listFlags({
    ...options,
    search: {
      ...withoutFilters,
      group: "auto",
      query,
      sort: isSearching ? ["", "auto"] : ["-", "changed"],
    },
  });

  const all = Arr.flatMap(groups, ({ rows }) => rows);

  const isCurrent = ({ flag }: ListedFlag) =>
    Option.contains(current, flag.key);

  const others = Arr.filter(all, (row) => !isCurrent(row));

  const recent = Fn.pipe(
    opened,
    Arr.map((key) => Arr.findFirst(others, ({ flag }) => flag.key === key)),
    Arr.getSomes,
    Arr.take(mostOpened)
  );

  const changed = Fn.pipe(
    others,
    Arr.filter((row) => !Arr.contains(recent, row)),
    Arr.take(mostRecent - recent.length)
  );

  const hits = Arr.take(
    [...others, ...Arr.filter(all, (row) => isCurrent(row))],
    mostHits
  );

  return {
    groups: Arr.filter(
      [
        { kind: "hits" as const, rows: isSearching ? hits : [] },
        { kind: "opened" as const, rows: isSearching ? [] : recent },
        { kind: "changed" as const, rows: isSearching ? [] : changed },
      ],
      ({ rows }) => Arr.isArrayNonEmpty(rows)
    ),
    total: isSearching ? all.length : 0,
  };
};
