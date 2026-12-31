import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Struct from "effect/Struct";

import type { EnvironmentId } from "#contracts/id.ts";
import { environmentIdsOf } from "#contracts/list/known.ts";
import type { KnownItems } from "#contracts/list/known.ts";
import { nameOrder } from "#contracts/list/name-order.ts";
import { phraseRankOf } from "#contracts/list/phrase.ts";
import type { ListQuestionSchema } from "#contracts/list/question.ts";
import { findersOf, isSearch, plain } from "#contracts/list/search.ts";
import type { SegmentOverviewSchema } from "#contracts/segment/overview.ts";
import { unknownPerson } from "#contracts/user/unknown-person.ts";

import type { SegmentPageSchema } from "./answer.ts";

export type Question = typeof ListQuestionSchema.Type;

export type Segment = typeof SegmentOverviewSchema.Type;

const sortIn = (language: Question["language"]) => {
  const order = Order.combine(
    Order.mapInput(nameOrder(language), ({ name }: Segment) => name),
    Order.mapInput(Order.String, ({ key }: Segment) => key)
  );

  return Fn.memoize((segments: KnownItems<Segment>["items"]) =>
    Arr.sort(segments, order)
  );
};

const sorted = { de: sortIn("de"), en: sortIn("en") };

const plainTextsOf = Fn.memoize(({ description, key, name }: Segment) => {
  const names = [plain(name), plain(key)];

  return { all: [...names, plain(description)], names };
});

const nothing = { excluded: 0, included: 0, rules: 0 };

const rowIn =
  (
    names: KnownItems<Segment>["names"],
    environmentId: EnvironmentId,
    language: Question["language"]
  ) =>
  (segment: Segment) => {
    const place = Arr.findFirst(
      segment.environments,
      (environment) => environment.environmentId === environmentId
    );

    const change = Option.flatMapNullishOr(
      place,
      ({ lastChange }) => lastChange
    );

    return {
      ...Struct.pick(segment, ["id", "key", "name"]),
      ...place.pipe(
        Option.map(Struct.pick(["excluded", "included", "rules"])),
        Option.getOrElse(() => nothing)
      ),
      changedAt: Option.map(change, ({ createdAt }) => createdAt),
      changedBy: change.pipe(
        Option.flatMapNullishOr(({ actorId }) => actorId),
        Option.map((id) => names.get(id) ?? unknownPerson[language])
      ),
      uses: Arr.countBy(
        segment.uses,
        (use) => use.environmentId === environmentId
      ),
    };
  };

const bestFirst = (segments: readonly Segment[], query: string) => {
  if (!isSearch(query)) {
    return segments;
  }

  const rankOf = phraseRankOf(query);

  const ranked = Arr.map(segments, (segment) => ({
    rank: rankOf(plainTextsOf(segment).names),
    segment,
  }));

  return Arr.map(
    Arr.sortWith(ranked, ({ rank }) => rank, Order.Number),
    ({ segment }) => segment
  );
};

/**
 * The first `rows` of the segments that fit a search, sorted by name. The search looks at the name,
 * the key and the description. The segment with exactly this name or key comes first, and then the
 * ones whose name or key starts with it.
 */
export const segmentPageOf = (
  { items: segments, names }: KnownItems<Segment>,
  { environmentId, language, query, rows }: Question & { readonly rows: number }
) => {
  const finders = findersOf(query);
  const rowOf = rowIn(names, environmentId, language);

  const found = Arr.filter(sorted[language](segments), (segment) =>
    Arr.every(finders, ({ isIn }) =>
      Arr.some(plainTextsOf(segment).all, (text) => isIn(text))
    )
  );

  return {
    count: found.length,
    environmentIds: environmentIdsOf(segments),
    rows: Arr.map(Arr.take(bestFirst(found, query), rows), (segment) =>
      rowOf(segment)
    ),
    total: segments.length,
  } satisfies Omit<
    typeof SegmentPageSchema.Type,
    "_tag" | "digest" | "version"
  >;
};
