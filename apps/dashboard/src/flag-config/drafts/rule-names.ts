import type { CurrentConfigSchema } from "@louver/contracts/flag/config";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Fn from "effect/Function";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Order from "effect/Order";

type Rules = FlagConfig["rules"];

type Names = readonly Option.Option<string>[];

/** The versions that a page knows, with names for their rules. */
export interface KnownVersions {
  /** The versions that a page has loaded or saved. */
  readonly seen: readonly (typeof CurrentConfigSchema.Type)[];
  /** The versions that the person sent. Nobody knows yet if the server has them. */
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

/**
 * Gives the rules of a segment names, which the server does not keep. A rule gets the name of the
 * same rule in a version that the page knows. A rule with other conditions counts as changed when
 * it stands between the same neighbours as before, and otherwise as a new one.
 */
export const nameRules = <V extends typeof CurrentConfigSchema.Type>(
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

  const same = Arr.reduce(
    versions,
    Arr.map(rules, () => Option.none<string>()) satisfies Names,
    (names: Names, known) => nameSame(names, rules, known.config.rules)
  );

  const names = Option.match(Arr.head(nearest), {
    onNone: () => same,
    onSome: (last) => nameChanged(same, last.config.rules),
  });

  const taken = Arr.flatMap(versions, (known) =>
    Arr.map(known.config.rules, ({ id }) => id)
  );

  return {
    ...version,
    config: {
      ...config,
      rules: Arr.zipWith(
        rules,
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
