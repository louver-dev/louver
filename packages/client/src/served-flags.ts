import type { ServedFlags } from "@louver/core/evaluation";

const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isServedFlags = (value: unknown): value is ServedFlags =>
  isObject(value) && "flags" in value && isObject(value.flags);

/**
 * Reads the flags from an event. It throws if the text contains no flags.
 *
 * @param text - The data of the event.
 * @returns The flags.
 */
export const parseServedFlags = (text: string) => {
  const parsed: unknown = JSON.parse(text);

  if (!isServedFlags(parsed)) {
    throw new Error("Louver sent a response that does not contain flags");
  }

  return parsed;
};
