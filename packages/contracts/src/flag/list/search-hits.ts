import * as Arr from "effect/Array";
import * as Fn from "effect/Function";

import { isSearch } from "#contracts/list/search.ts";

import { arrangeFlags } from "./arrange.ts";
import type { FoundFlag, KnownFlags } from "./arrange.ts";
import type { FlagHitsSchema, HitsQuestionSchema } from "./hits.ts";
import { listed } from "./page.ts";

const mostHits = 7;
const mostOpened = 3;
const mostRecent = 6;

/** The flags that a search beside a page offers. */
export const hitsOf = (
  known: KnownFlags,
  { current, opened, ...question }: typeof HitsQuestionSchema.Type
) => {
  const isSearching = isSearch(question.query);

  const { rows: all } = arrangeFlags(known, {
    ...question,
    group: "auto",
    maintainer: [],
    sort: isSearching ? ["", "auto"] : ["-", "changed"],
    state: [],
    tag: [],
  });

  const others = Arr.filter(all, ({ flag }) => flag.key !== current);
  const onPage = Arr.filter(all, ({ flag }) => flag.key === current);

  const recent = Fn.pipe(
    opened,
    Arr.flatMap((key) => Arr.filter(others, ({ flag }) => flag.key === key)),
    Arr.take(mostOpened)
  );

  const changed = Fn.pipe(
    Arr.take(others, mostRecent),
    Arr.filter((row) => !Arr.some(recent, (other) => other === row)),
    Arr.take(mostRecent - recent.length)
  );

  const groups: readonly {
    readonly kind: "changed" | "hits" | "opened";
    readonly rows: readonly FoundFlag[];
  }[] = isSearching
    ? [{ kind: "hits", rows: Arr.take([...others, ...onPage], mostHits) }]
    : [
        { kind: "opened", rows: recent },
        { kind: "changed", rows: changed },
      ];

  return {
    groups: Fn.pipe(
      groups,
      Arr.filter(({ rows }) => Arr.isReadonlyArrayNonEmpty(rows)),
      Arr.map(({ kind, rows }) => ({
        kind,
        rows: Arr.map(rows, listed(known, question)),
      }))
    ),
    total: isSearching ? all.length : 0,
  } satisfies Omit<typeof FlagHitsSchema.Type, "version">;
};
