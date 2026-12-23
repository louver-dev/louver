import type { ServedFlags } from "@louver/core/evaluation";

const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null;

const isServedFlags = (value: unknown): value is ServedFlags =>
  isObject(value) &&
  "version" in value &&
  "flags" in value &&
  isObject(value.flags);

export const parseServedFlags = (text: string) => {
  const parsed: unknown = JSON.parse(text);

  if (!isServedFlags(parsed)) {
    throw new Error("Louver sent something else than flags");
  }

  return parsed;
};
