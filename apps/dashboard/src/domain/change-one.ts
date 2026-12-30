import * as Arr from "effect/Array";

/** A list with a `change` in the items for which `isIt` is true, to show it before the server answers. */
export const changeOne = <A extends object>(
  items: readonly A[],
  isIt: (item: A) => boolean,
  change: Partial<A>
) => Arr.map(items, (item) => (isIt(item) ? { ...item, ...change } : item));
