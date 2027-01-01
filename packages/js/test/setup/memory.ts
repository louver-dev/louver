import type { ChangeRecord } from "@louver/core/change/step";
import type { SavedFlags } from "@louver/core/saved";

export const editor = { id: "17", role: "editor" } as const;

/** For an app that only reads. */
export const save = async () => await Promise.resolve(false);

/** A database in the memory of the test. It stores only the next version. */
export const createMemory = (initial?: SavedFlags) => {
  let saved = initial;
  const changes: ChangeRecord[] = [];

  return {
    changes,
    saved: () => saved,
    database: {
      load: async () => await Promise.resolve(structuredClone(saved)),
      save: async (next: SavedFlags, change: ChangeRecord) => {
        const isNext = next.version === (saved?.version ?? 0) + 1;

        if (isNext) {
          saved = structuredClone(next);

          changes.push(change);
        }

        return await Promise.resolve(isNext);
      },
    },
  };
};
