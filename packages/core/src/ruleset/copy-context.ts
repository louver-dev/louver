import { isList } from "#core/check/plain.ts";

import type { WrittenContext, WrittenEntry } from "./context.ts";

type Writable<Value> = { -readonly [Name in keyof Value]: Value[Name] };

const copyEntry = (entry: WrittenEntry) => {
  const copy: Writable<WrittenEntry> = { ...entry };

  for (const name of ["key", ...Object.getOwnPropertyNames(entry)]) {
    const value = Object.hasOwn(copy, name) ? copy[name] : entry[name];

    copy[name] = isList(value) ? [value].flat() : value;
  }

  return copy;
};

/** Copies a context with its lists, so that later changes of the app do not reach it. Each flag has the same value for the copy, also if a class gives the user its key, or if an attribute is not enumerable. */
export const copyContext = (context: WrittenContext) =>
  Object.fromEntries(
    Object.getOwnPropertyNames(context).map((kind) => {
      const entry = context[kind];

      return [kind, entry && copyEntry(entry)];
    })
  );
