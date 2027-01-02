import type {
  PlacesSchema,
  UnwantedKeySchema,
} from "@louver/contracts/ruleset/key-places";
import type {
  AttributeCondition,
  Condition,
} from "@louver/core/ruleset/condition";
import type { KeyList } from "@louver/core/ruleset/segment";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Str from "effect/String";

import { hasWord } from "./key-text.ts";

/** The parts of a flag or a segment that can have keys. */
export interface KeyPlaces {
  readonly lists: readonly KeyList[];
  readonly rules: readonly { readonly conditions: readonly Condition[] }[];
  /** The ids of the variants that it serves. */
  readonly variants: readonly string[];
}

const keyAttribute = "key";

/** Decides whether the values of a condition are keys that have to go. */
export const meansKey =
  ({ attributes, kind }: typeof UnwantedKeySchema.Type) =>
  (condition: Pick<AttributeCondition, "attribute" | "kind">) =>
    condition.attribute === keyAttribute
      ? condition.kind === kind
      : attributes === "all" ||
        Arr.some(
          attributes,
          (meant) =>
            meant.attribute === condition.attribute &&
            meant.kind === condition.kind
        );

const valuesOf = (condition: Condition) =>
  condition.type === "attribute" && "values" in condition.test
    ? Arr.map(condition.test.values, (value) => ({
        attribute: condition.attribute,
        kind: condition.kind,
        value: String(value),
      }))
    : [];

const valuesIn = ({ lists, rules }: KeyPlaces) => [
  ...Arr.flatMap(lists, (list) =>
    Arr.map(list.keys, (value) => ({
      attribute: keyAttribute,
      kind: list.kind,
      value,
    }))
  ),
  ...Arr.flatMap(rules, ({ conditions }) =>
    Arr.flatMap(conditions, (condition) => valuesOf(condition))
  ),
];

/** Finds the other attributes that have the text of a key in a rule. */
export const attributesWith = (places: KeyPlaces, key: string) =>
  Arr.flatMap(valuesIn(places), ({ value, ...place }) =>
    value === key && place.attribute !== keyAttribute ? [place] : []
  ) satisfies (typeof PlacesSchema.Type)["attributes"];

const namesIn = ({ rules, variants }: KeyPlaces) => [
  ...variants,
  ...Arr.flatMap(rules, ({ conditions }) =>
    Arr.flatMap(conditions, (condition) =>
      condition.type === "segment"
        ? [condition.segment]
        : [
            condition.attribute,
            ...("value" in condition.test
              ? [String(condition.test.value)]
              : []),
          ]
    )
  ),
];

/** Decides whether a configuration has a key as the name of a variant, a segment or an attribute, or as a number that a rule compares with. */
export const hasName = (places: KeyPlaces, key: string) =>
  Arr.some(namesIn(places), (name) => hasWord(name, key));

const spellingOf = Fn.flow(Str.trim, Str.toLowerCase);

/** Finds what looks like a key that is gone: the same key of another kind, and other spellings, also with a space or a line break around it. */
export const similarIn = (places: KeyPlaces, key: string) =>
  Arr.flatMap(valuesIn(places), ({ attribute, kind, value }) => {
    const isSimilar =
      value === key
        ? attribute === keyAttribute
        : Str.isNonEmpty(value) && spellingOf(value) === spellingOf(key);

    return isSimilar ? [{ key: value, kind }] : [];
  }) satisfies (typeof PlacesSchema.Type)["similar"];

const entriesIn = ({ lists }: KeyPlaces) =>
  Arr.reduce(lists, 0, (sum, { keys }) => sum + keys.length);

/** Counts what a configuration loses with a key. A rule that stays has to be the same object in `after`. It is `undefined` if the configuration loses nothing. */
export const lossBetween = (
  before: KeyPlaces,
  after: KeyPlaces,
  unwanted: typeof UnwantedKeySchema.Type
) => {
  const same = new Set(before.rules);
  const isMeant = meansKey(unwanted);

  const isAboutPart = (condition: Condition) =>
    condition.type === "attribute" &&
    condition.test.operator !== "in" &&
    isMeant(condition) &&
    Arr.some(valuesOf(condition), ({ value }) => value === unwanted.key);

  const loss = {
    changedRules: Arr.countBy(after.rules, (rule) => !same.has(rule)),
    deletedRules: before.rules.length - after.rules.length,
    entries: entriesIn(before) - entriesIn(after),
    rulesAboutParts: Arr.countBy(before.rules, ({ conditions }) =>
      Arr.some(conditions, (condition) => isAboutPart(condition))
    ),
  };

  return loss.changedRules + loss.deletedRules + loss.entries === 0
    ? undefined
    : loss;
};
