import type { ChangeRecord } from "@louver/core/change/step";
import type { SavedFlags } from "@louver/core/saved";
import { createLouver } from "@louver/js";
import { createTrace } from "vitest-spock";

import { color } from "./any-client.ts";
import { createMemory, editor } from "./memory.ts";

/** Each server adds its name to the tags of one flag, all at the same time. Records every `load` and `save` for `spec/saved-flags.spock`. */
export const recordServers = async (servers: readonly string[]) => {
  const { database, saved } = createMemory();

  const observe = () => ({
    changes: saved()?.flags["color"]?.tags ?? [],
    version: saved()?.version ?? 0,
  });

  const trace = createTrace({ outcome: "Loaded", saved: observe() });

  const connect = (server: string) =>
    createLouver({
      database: {
        load: async () => {
          const loaded = database.load();

          trace.step("load", [server], { outcome: "Loaded", saved: observe() });

          return await loaded;
        },
        save: async (next: SavedFlags, change: ChangeRecord) => {
          const before = observe().version;
          const isStored = database.save(next, change);
          const after = observe();

          trace.step("save", [server], {
            outcome: after.version === before ? "Refused" : "Stored",
            saved: after,
          });

          return await isStored;
        },
      },
    });

  await Promise.all(
    servers.map(async (server) => {
      await connect(server)
        .as(editor)
        .changeFlag(color, (flag) => ({
          ...flag,
          tags: [...flag.tags, server],
        }));
    })
  );

  return { trace, arrived: observe().changes };
};
