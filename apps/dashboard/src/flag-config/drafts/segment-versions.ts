import type { CurrentConfigSchema } from "@louver/contracts/flag/config";
import type { CurrentSegmentConfigSchema } from "@louver/contracts/segment/config";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Fn from "effect/Function";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Order from "effect/Order";

import type { DraftEntry } from "./draft-entry.ts";
import { configOfSegment } from "./segment-config.ts";

type Rules = FlagConfig["rules"];

type Names = readonly Option.Option<string>[];

interface KnownVersions {
  readonly seen: readonly (typeof CurrentConfigSchema.Type)[];
  readonly sent: readonly (typeof CurrentConfigSchema.Type)[];
}

const hasSameRules = (left: Rules, right: Rules) =>
  Equal.equals(
    Arr.map(left, ({ conditions }) => conditions),
    Arr.map(right, ({ conditions }) => conditions)
  );

const isTaken = (names: Names, id: string) =>
  Arr.some(names, Option.contains(id));

const nameSame = (names: Names, rules: Rules, known: Rules) =>
  Arr.reduce(known, names, (found, { conditions, id }) => {
    if (isTaken(found, id)) {
      return found;
    }

    const place = Arr.findFirstIndex(
      Arr.zip(rules, found),
      ([rule, name]) =>
        Option.isNone(name) && Equal.equals(rule.conditions, conditions)
    );

    return Option.match(place, {
      onNone: () => found,
      onSome: (at) =>
        Arr.map(found, (name, index) =>
          index === at ? Option.some(id) : name
        ),
    });
  });

const nearestName = (names: Names) => ({
  distance: Option.getOrElse(
    Arr.findFirstIndex(names, (name) => Option.isSome(name)),
    () => names.length
  ),
  name: Option.firstSomeOf(names),
});

const neighboursOf = (names: Names, place: number) => ({
  after: nearestName(Arr.drop(names, place + 1)),
  before: nearestName(Arr.reverse(Arr.take(names, place))),
});

const nameChanged = (names: Names, known: Rules) => {
  const knownNames = Arr.map(known, ({ id }) =>
    Option.liftPredicate(id, (name) => isTaken(names, name))
  );

  return Arr.map(names, (name, place) =>
    Option.orElse(name, () =>
      Fn.pipe(
        known,
        Arr.findFirst(
          (_rule, at) =>
            Arr.get(knownNames, at).pipe(Option.flatten, Option.isNone) &&
            Equal.equals(
              neighboursOf(knownNames, at),
              neighboursOf(names, place)
            )
        ),
        Option.map(({ id }) => id)
      )
    )
  );
};

const newName = (wanted: string, taken: readonly string[]): string =>
  Arr.contains(taken, wanted) ? newName(`${wanted}.`, taken) : wanted;

const ruleNames = ({ config }: typeof CurrentConfigSchema.Type) =>
  Arr.map(config.rules, ({ id }) => id);

const unnamed = (rules: Rules) =>
  Arr.map(rules, () => Option.none<string>()) satisfies Names;

const withNames = <V extends typeof CurrentConfigSchema.Type>(
  version: V,
  names: Names,
  taken: readonly string[]
) => {
  const { config, revision } = version;

  return {
    ...version,
    config: {
      ...config,
      rules: Arr.zipWith(
        config.rules,
        Arr.map(names, (name, place) =>
          Option.getOrElse(name, () =>
            newName(`${revision}.${Num.increment(place)}`, taken)
          )
        ),
        (rule, id) => ({ ...rule, id })
      ),
    },
  };
};

const nameRules = <V extends typeof CurrentConfigSchema.Type>(
  version: V,
  { seen, sent }: KnownVersions
) => {
  const { config, revision } = version;
  const { rules } = config;

  const nearest = Arr.sortWith(
    seen,
    (known) => Math.abs(known.revision - revision),
    Order.Number
  );

  const own = Arr.findFirst(
    [...nearest, ...sent],
    (known) =>
      known.revision === revision && hasSameRules(known.config.rules, rules)
  );

  if (Option.isSome(own)) {
    return {
      ...version,
      config: { ...config, rules: own.value.config.rules },
    };
  }

  const versions = [...nearest, ...sent];

  const same = Arr.reduce(versions, unnamed(rules), (names: Names, known) =>
    nameSame(names, rules, known.config.rules)
  );

  const names = Option.match(Arr.head(nearest), {
    onNone: () => same,
    onSome: (last) => nameChanged(same, last.config.rules),
  });

  return withNames(
    version,
    names,
    Arr.flatMap(versions, (known) => ruleNames(known))
  );
};

/**
 * The segment that a page has loaded. The server does not keep names for the rules of a segment. A
 * rule gets the one from the nearest version that the draft of the person knows, so that an edit
 * still finds it after somebody else has saved.
 */
export const loadedSegment = (
  { config, revision }: typeof CurrentSegmentConfigSchema.Type,
  { draft, newest, running, unanswered }: DraftEntry
) =>
  nameRules(
    { config: configOfSegment(config), revision },
    {
      seen: [
        ...Option.toArray(newest),
        ...draft.pipe(
          Option.map(({ base }) => base),
          Option.toArray
        ),
      ],
      sent: Arr.map(
        [...Option.toArray(running), ...unanswered],
        ({ result }) => result
      ),
    }
  );

/**
 * The configuration of an older version of a segment, for a draft on top of `current`. Its rules get the
 * names of the same rules in `current`, so that the draft changes only what is different.
 */
export const restoredSegment = (
  config: FlagConfig,
  current: typeof CurrentConfigSchema.Type
) =>
  nameRules(
    { config, revision: current.revision },
    { seen: [current], sent: [] }
  ).config;

const nameAfter = <V extends typeof CurrentConfigSchema.Type>(
  version: V,
  next: typeof CurrentConfigSchema.Type
) => {
  const { rules } = version.config;
  const known = next.config.rules;
  const names = nameChanged(nameSame(unnamed(rules), rules, known), known);

  return withNames(version, names, ruleNames(next));
};

/**
 * The versions of a segment, the newest first. Two that follow each other have the same name for the
 * same rule, so they show what changed between them, wherever the list begins.
 */
export const segmentVersions = <V extends typeof CurrentConfigSchema.Type>(
  versions: readonly V[]
) =>
  Arr.reduce(versions, Arr.empty<V>(), (named, version) => [
    ...named,
    Option.match(Arr.last(named), {
      onNone: () => version,
      onSome: (next) => nameAfter(version, next),
    }),
  ]);
