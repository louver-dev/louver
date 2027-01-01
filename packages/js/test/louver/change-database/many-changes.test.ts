import { fc, it } from "@fast-check/vitest";
import type { ChangeRecord } from "@louver/core/change/step";
import type { SavedFlags } from "@louver/core/saved";
import { createLouver } from "@louver/js";
import { describe, expect } from "vite-plus/test";

import { color } from "#test/setup/any-client.ts";
import { createMemory, editor } from "#test/setup/memory.ts";

const tags = fc.uniqueArray(
  fc.constantFrom("beta", "checkout", "mobile", "new", "shop", "web"),
  {
    maxLength: 6,
    minLength: 2,
  }
);

describe("changes of two servers at the same time", () => {
  it.prop([fc.scheduler(), tags])(
    "all arrive, in any order of the answers of the database",
    async (scheduler, names) => {
      const { changes, database } = createMemory();

      const connect = () =>
        createLouver({
          database: {
            load: async () => await scheduler.schedule(database.load()),
            save: async (next: SavedFlags, change: ChangeRecord) =>
              await scheduler.schedule(database.save(next, change)),
          },
        });

      const servers = [connect(), connect()];

      const added = names.map(async (name, index) => {
        await servers[index % 2]?.as(editor).changeFlag(color, (flag) => ({
          ...flag,
          tags: [...flag.tags, name],
        }));
      });

      await scheduler.waitFor(Promise.all(added));

      const saved = await database.load();

      expect(saved?.flags["color"]?.tags.toSorted()).toStrictEqual(
        names.toSorted()
      );

      expect(changes).toHaveLength(names.length);
    }
  );
});
