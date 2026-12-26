import * as Arr from "effect/Array";

/** Puts neighbours with the same `nameOf` into one group. The time grows only with the number of items. */
export const groupNeighbours = <A, N extends number | string>(
  items: readonly A[],
  nameOf: (item: A) => N
) => {
  const names = Arr.map(items, (item) => nameOf(item));

  const starts = Arr.flatMap(names, (name, index) =>
    index > 0 && names[index - 1] === name ? [] : [{ index, name }]
  );

  return Arr.map(starts, ({ index, name }, at) => ({
    items: items.slice(index, starts[at + 1]?.index),
    name,
  }));
};
