export const findRepeats = (
  places: readonly {
    readonly id: string;
    readonly issue: string;
    readonly path: readonly PropertyKey[];
  }[]
) => {
  const firstPlaces = new Map(
    places.toReversed().map((place) => [place.id, place])
  );

  return places.flatMap((place) =>
    firstPlaces.get(place.id) === place
      ? []
      : { issue: place.issue, path: place.path }
  );
};
