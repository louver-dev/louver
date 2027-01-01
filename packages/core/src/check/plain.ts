export const isList = (value: unknown): value is readonly unknown[] =>
  Array.isArray(value);

/** Tells if JSON keeps the value as an object. It does not keep a `Date`, a `Map` or an object of a class. */
export const isObject = (value: unknown): value is object => {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const prototype: unknown = Object.getPrototypeOf(value);

  return prototype === null || Object.getPrototypeOf(prototype) === null;
};
