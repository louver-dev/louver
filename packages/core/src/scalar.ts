export const isBoolean = (value: unknown): value is boolean =>
  typeof value === "boolean";

export const isNumber = (value: unknown): value is number =>
  typeof value === "number";

export const isText = (value: unknown): value is string =>
  typeof value === "string";
