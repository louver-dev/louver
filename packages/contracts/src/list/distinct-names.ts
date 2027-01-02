import * as Arr from "effect/Array";
import * as MutableHashMap from "effect/MutableHashMap";
import * as Option from "effect/Option";

/**
 * Gives each item a `label`: its name, and a detail after it if another item has the same name, such as
 * `Kiosk (kiosk)`, `Kiosk (kiosk-2)` and `Bakery`. The `place` counts the items with this name, from 1.
 */
export const distinctNames = <Item extends { readonly name: string }>(
  items: readonly Item[],
  detailOf: (item: Item, place: number) => string
) => {
  const counts = MutableHashMap.empty<string, number>();

  const countOf = (name: string) =>
    counts.pipe(
      MutableHashMap.get(name),
      Option.getOrElse(() => 0)
    );

  const places = Arr.map(items, ({ name }) => {
    const place = countOf(name) + 1;

    MutableHashMap.set(counts, name, place);

    return place;
  });

  return Arr.zipWith(items, places, (item, place) => ({
    ...item,
    label:
      countOf(item.name) > 1
        ? `${item.name} ${detailOf(item, place)}`
        : item.name,
  }));
};
