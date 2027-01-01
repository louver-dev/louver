import { isList, isObject } from "./check/plain.ts";

/** Tells if JSON writes both values in the same way. The order of properties does not count, because a `jsonb` column changes it. */
export const isSame: <Value>(left: Value, right: Value) => boolean = (
  left,
  right
) => {
  if (left === right) {
    return true;
  }

  if (isList(left) && isList(right)) {
    return (
      left.length === right.length &&
      left.every((item, index) => isSame(item, right[index]))
    );
  }

  if (!isObject(left) || !isObject(right)) {
    return false;
  }

  const entries = [...new Map<string, unknown>(Object.entries(left))];
  const others = new Map<string, unknown>(Object.entries(right));

  return (
    entries.length === others.size &&
    entries.every(
      ([name, value]) => others.has(name) && isSame(value, others.get(name))
    )
  );
};
