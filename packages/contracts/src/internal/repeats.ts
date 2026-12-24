import * as Arr from "effect/Array";
import * as Fn from "effect/Function";

export const findRepeats = (
  places: readonly {
    readonly id: string;
    readonly issue: string;
    readonly path: readonly PropertyKey[];
  }[]
) => {
  const firstPlaces = new Map(
    Fn.pipe(
      places,
      Arr.reverse,
      Arr.map((place) => [place.id, place] as const)
    )
  );

  return Arr.flatMap(places, (place) =>
    firstPlaces.get(place.id) === place
      ? []
      : [{ issue: place.issue, path: place.path }]
  );
};
