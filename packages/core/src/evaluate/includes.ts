const longestSearch = 16;

const indexes = new WeakMap<readonly unknown[], ReadonlySet<unknown>>();

const indexOf = (list: readonly unknown[]) => {
  const known = indexes.get(list);

  if (known !== undefined) {
    return known;
  }

  const index = new Set(list);

  indexes.set(list, index);

  return index;
};

/** Finds a value in a list of any length in the same time. Do not change the list after the first call. */
export const includes = <Item>(list: readonly Item[], value: Item) =>
  list.length <= longestSearch
    ? list.includes(value)
    : indexOf(list).has(value);
