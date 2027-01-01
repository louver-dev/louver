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

const keyPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u;

/** Tells if a text can be the key of a flag or a segment, or the id of a variant. */
export const hasKeyForm = (value: string) => keyPattern.test(value);
