import type { PlacesSchema } from "@louver/contracts/ruleset/key-places";
import * as Arr from "effect/Array";
import * as HashMap from "effect/HashMap";
import * as HashSet from "effect/HashSet";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Struct from "effect/Struct";

import type { InspectedVersion, StoredThing } from "./key-source.ts";

type Places = typeof PlacesSchema.Type;

type LosingThing = Places["things"][number];

type Named = Pick<StoredThing, "name" | "project" | "type">;

const inOrder = Arr.sortBy(
  Order.mapInput(Order.String, ({ project }: Named) => project.name),
  Order.mapInput(Order.String, ({ type }: Named) => type),
  Order.mapInput(Order.String, ({ name }: Named) => name)
);

const shownOf = (thing: StoredThing) =>
  Struct.pick(thing, ["key", "name", "project", "type"]);

const thingWithoutLoss = (thing: StoredThing) => {
  const start: LosingThing = {
    ...shownOf(thing),
    inUse: [],
    olderVersions: 0,
  };

  return start;
};

/** What a search knows at its start. */
export const nothingFound = {
  attributes: HashSet.empty<(typeof PlacesSchema.Type)["attributes"][number]>(),
  similar: HashSet.empty<(typeof PlacesSchema.Type)["similar"][number]>(),
  things: HashMap.empty<string, (typeof PlacesSchema.Type)["things"][number]>(),
  named: HashMap.empty<string, StoredThing>(),
};

const withLoss = (
  known: LosingThing,
  { environment, isInUse }: InspectedVersion,
  loss: NonNullable<InspectedVersion["loss"]>
) =>
  isInUse
    ? { ...known, inUse: Arr.append(known.inUse, { ...loss, environment }) }
    : { ...known, olderVersions: known.olderVersions + 1 };

/** Adds a version to what a search knows. It keeps only numbers of older versions, because there can be many. */
export const withVersion = (
  found: typeof nothingFound,
  version: InspectedVersion
) => {
  const { attributes, id, loss, similar } = version;

  const known = found.things.pipe(
    HashMap.get(id),
    Option.getOrElse(() => thingWithoutLoss(version))
  );

  return {
    attributes: HashSet.union(
      found.attributes,
      HashSet.fromIterable(attributes)
    ),
    similar: HashSet.union(found.similar, HashSet.fromIterable(similar)),
    things:
      loss === undefined
        ? found.things
        : HashMap.set(found.things, id, withLoss(known, version, loss)),
    named: version.hasName
      ? HashMap.set(found.named, id, version)
      : found.named,
  };
};

/** Puts together what somebody sees before they delete a key. */
export const foundPlaces = ({
  found,
  mentions,
  state,
}: {
  readonly found: typeof nothingFound;
  readonly mentions: readonly StoredThing[];
  readonly state: string;
}) => {
  const withText = HashMap.setMany(
    found.named,
    Arr.map(mentions, (thing) => [thing.id, thing] as const)
  );

  return {
    state,
    attributes: Arr.fromIterable(found.attributes),
    similar: Arr.fromIterable(found.similar),
    texts: withText.pipe(
      HashMap.toValues,
      Arr.map((thing) => shownOf(thing)),
      inOrder
    ),
    things: found.things.pipe(HashMap.values, inOrder),
  } satisfies Places;
};
