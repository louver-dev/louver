import type { Flag } from "#core/ruleset/flag.ts";
import type { Ruleset } from "#core/ruleset/ruleset.ts";
import type { Segment } from "#core/ruleset/segment.ts";

/** A flag with everything that people see and change. `Flag` is what an SDK needs. */
export interface SavedFlag extends Flag {
  readonly name: string;
  readonly description: string;
  readonly tags: readonly string[];
  /** The id of the person who looks after the flag. Empty if there is nobody. */
  readonly maintainer: string;
}

export interface SavedSegment extends Segment {
  readonly name: string;
  readonly description: string;
}

export interface SavedSdkKey {
  /** A `server` key reads all rules. A `client` key reads only the values of flags with `clientSide: true`. */
  readonly kind: "client" | "server";
  readonly name: string;
  /** The SHA-256 of the secret as 64 hex digits. Nobody can read the secret again. */
  readonly hash: string;
  /** The end of the secret, so that people recognize it. */
  readonly lastCharacters: string;
  /** In the form of `toISOString()`, such as `2027-01-01T09:30:00.000Z`. */
  readonly createdAt: string;
}

/**
 * All flags of one environment, as an app saves them. Change them only through Louver.
 *
 * An app keeps this object for years, and processes with different releases of Louver read it at the
 * same time. So a change of these types has rules:
 *
 * - A property always exists, and Louver refuses one that it does not know. An older release would
 *   lose it with its next change.
 * - A new property needs the next `format`. Louver writes the lowest format that can hold the flags,
 *   and leaves the new property out while nobody uses it. Older processes can read the flags until
 *   then. After it, they keep their last values, and the error asks for an update.
 * - Louver reads every older format.
 * - The form of a key and the 32 levels of a value belong to the format. The longest name,
 *   description and tag and the most tags do not: only a change checks them, so they can grow.
 * - The order of a list has a meaning. The order of properties has none, because a `jsonb` column
 *   changes it.
 */
export interface SavedFlags {
  readonly format: 1;
  /** Goes up by one with each change. */
  readonly version: number;
  /** By the key of the flag. */
  readonly flags: Readonly<Record<string, SavedFlag>>;
  /** By the key of the segment. */
  readonly segments: Readonly<Record<string, SavedSegment>>;
  /** By the id of the SDK key. */
  readonly sdkKeys: Readonly<Record<string, SavedSdkKey>>;
}

/** The state before the first change. */
export const nothingSaved: SavedFlags = {
  flags: {},
  format: 1,
  sdkKeys: {},
  segments: {},
  version: 0,
};

const mapValues = <Value, Mapped>(
  record: Readonly<Record<string, Value>>,
  map: (value: Value) => Mapped
) =>
  Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key, map(value)])
  );

/** What an SDK needs of the saved flags. It has no names, descriptions, tags or SDK keys. */
export const rulesetOf: (saved: SavedFlags) => Ruleset = ({
  flags,
  segments,
  version,
}) => ({
  flags: mapValues(
    flags,
    ({
      clientSide,
      fallthrough,
      offVariant,
      on,
      rules,
      salt,
      targets,
      variants,
    }) => ({
      clientSide,
      fallthrough,
      offVariant,
      on,
      rules,
      salt,
      targets,
      variants,
    })
  ),
  segments: mapValues(segments, ({ excluded, included, rules }) => ({
    excluded,
    included,
    rules,
  })),
  version,
});
