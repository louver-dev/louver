import type { FlagDatabase } from "@louver/js";

let row: { readonly flags: string; readonly version: number } | undefined;

/** The flags of an app, as JSON in one row. */
export const flagTable: FlagDatabase = {
  load: async () => {
    const loaded: unknown = JSON.parse(row?.flags ?? "null");

    return await Promise.resolve(loaded);
  },
  save: async (next) => {
    const isNext = next.version === (row?.version ?? 0) + 1;

    if (isNext) {
      row = { flags: JSON.stringify(next), version: next.version };
    }

    return await Promise.resolve(isNext);
  },
};
