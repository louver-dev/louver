/** Replaces the changed entries of a record and leaves out the removed ones. */
export const merge = <Value>(
  before: Readonly<Record<string, Value>>,
  changed: Readonly<Record<string, Value>>,
  removed: readonly string[]
) => {
  if (removed.length === 0) {
    return { ...before, ...changed };
  }

  const gone = new Set(removed);

  return {
    ...Object.fromEntries(
      Object.entries(before).filter(([key]) => !gone.has(key))
    ),
    ...changed,
  };
};
