import type { ProjectId } from "@louver/contracts/id";
import type {
  ThingSchema,
  UnwantedKeySchema,
} from "@louver/contracts/ruleset/key-places";
import type { Name } from "@louver/contracts/text";
import type { EffectDrizzleQueryError as QueryFailed } from "drizzle-orm/effect-core/errors";
import type * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import type * as Schema from "effect/Schema";
import type * as Stream from "effect/Stream";

import type {
  attributesWith,
  lossBetween,
  similarIn,
} from "./configs-with-key.ts";

/** A flag or a segment in the database. */
export interface StoredThing extends Schema.Schema.Type<typeof ThingSchema> {
  readonly id: string;
  readonly projectId: ProjectId;
}

/** One version of a flag or a segment that can have the text of a key. */
export interface InspectedVersion extends StoredThing {
  /** The other attributes that have the text in a rule. */
  readonly attributes: ReturnType<typeof attributesWith>;
  /** The name of the environment. */
  readonly environment: Name;
  /** Whether the key is the name of something in the version, or a number that a rule compares with. It stays there. */
  readonly hasName: boolean;
  readonly isInUse: boolean;
  /** What goes together with the key. It is `undefined` if the version does not have the key. */
  readonly loss: ReturnType<typeof lossBetween>;
  /** What only looks like the key, and stays. */
  readonly similar: ReturnType<typeof similarIn>;
}

/** A version that lost the key. */
export type CleanedVersion = StoredThing & Pick<InspectedVersion, "isInUse">;

/** Takes a key out of the versions that were there when it began. */
export interface KeyDeletion {
  /** Takes the key out of all versions in use. Each environment gets a new version without it. */
  readonly cleanInUse: Effect.Effect<readonly CleanedVersion[], QueryFailed>;
  /** Takes the key out of older versions, of at most 2,000 or about 32 MiB for each call. Pass what `next` returned to go on, and 0 at first. It leaves a version that somebody saved after the deletion began, because nobody confirmed that one. */
  readonly cleanOlder: (after: number) => Effect.Effect<
    {
      readonly cleaned: readonly CleanedVersion[];
      readonly next: Option.Option<number>;
    },
    QueryFailed
  >;
}

/** All flags or all segments, with all their versions. */
export interface KeySource {
  readonly beginDeletion: (
    unwanted: typeof UnwantedKeySchema.Type
  ) => Effect.Effect<KeyDeletion, QueryFailed>;
  readonly inspect: (
    unwanted: typeof UnwantedKeySchema.Type
  ) => Stream.Stream<InspectedVersion, QueryFailed>;
  /** Finds what has the key in a text or in a variant. */
  readonly mentions: (
    unwanted: typeof UnwantedKeySchema.Type
  ) => Stream.Stream<StoredThing, QueryFailed>;
}
