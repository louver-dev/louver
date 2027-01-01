import type { SavedFlags } from "@louver/core/saved";
import { createLouver } from "@louver/js";
import { describe, expect, it, vi } from "vite-plus/test";

import { color } from "#test/setup/any-client.ts";
import { savedColor, useFakeTime } from "#test/setup/database.ts";
import { createMemory, editor } from "#test/setup/memory.ts";

const atOnce = async () => {
  await Promise.resolve();
};

const startLouver = (initial: SavedFlags) => {
  useFakeTime();

  let memory = createMemory(initial);
  let steps = { afterLoad: atOnce, afterSave: atOnce, beforeLoad: atOnce };

  const louver = createLouver({
    database: {
      load: async () => {
        const { afterLoad, beforeLoad } = steps;
        const { database } = memory;

        await beforeLoad();

        const loaded = await database.load();

        await afterLoad();

        return loaded;
      },
      save: async (next, change) => {
        const isStored = await memory.database.save(next, change);

        await steps.afterSave();

        return isStored;
      },
    },
  });

  const refreshSlowly = () => {
    const { promise, resolve } = Promise.withResolvers<undefined>();

    const afterLoad = async () => {
      await promise;
    };

    steps = { ...steps, afterLoad };

    const refreshed = louver.refresh();

    steps = { ...steps, afterLoad: atOnce };

    return async () => {
      resolve(undefined);

      await refreshed;
    };
  };

  const duringLoads = (
    values: readonly string[],
    change: (value: string) => Promise<void>
  ) => {
    const [value, ...rest] = values;

    const beforeLoad = async () => {
      steps = { ...steps, beforeLoad: atOnce };

      await (value === undefined ? undefined : change(value));

      duringLoads(rest, change);
    };

    steps = { ...steps, beforeLoad };
  };

  const duringNextLoad = (change: () => Promise<void>) => {
    const afterLoad = async () => {
      steps = { ...steps, afterLoad: atOnce };

      await change();
    };

    steps = { ...steps, afterLoad };
  };

  return {
    duringLoads,
    duringNextLoad,
    louver,
    refreshSlowly,
    backUp: () => memory.saved() ?? initial,
    changeElsewhere: async (value: string) => {
      const { database } = memory;

      await createLouver({ database }).as(editor).serve(color, value);
    },
    people: louver.as(editor),
    duringSave: (afterSave: () => Promise<void>) => {
      steps = { ...steps, afterSave };
    },
    restore: (saved: SavedFlags) => {
      memory = createMemory(saved);
    },
  };
};

describe("a load that started before a change", () => {
  it("does not bring the old flags back after the clock jumped", async () => {
    const { louver, people, refreshSlowly } = startLouver(savedColor("red"));

    const finish = refreshSlowly();

    await people.serve(color, "blue");

    vi.setSystemTime(Date.now() + 3_600_000);

    await finish();

    await expect(louver.get(color)).resolves.toBe("blue");
  });

  it("does not bring older flags back if the last change had nothing to do", async () => {
    const { changeElsewhere, louver, people, refreshSlowly } = startLouver(
      savedColor("red")
    );

    await people.serve(color, "blue");

    const finish = refreshSlowly();

    await changeElsewhere("green");

    await people.serve(color, "green");

    vi.setSystemTime(Date.now() + 3_600_000);

    await finish();

    await expect(louver.get(color)).resolves.toBe("green");
  });

  it("does not bring the flags back that the database had before somebody restored it", async () => {
    const { louver, people, refreshSlowly, restore } = startLouver(
      savedColor("red", 9)
    );

    const finish = refreshSlowly();

    restore(savedColor("green"));

    await people.serve(color, "blue");

    await finish();

    await expect(louver.get(color)).resolves.toBe("blue");
  });

  it("does not bring flags back after a restore to the flags that this process already has", async () => {
    const { backUp, changeElsewhere, louver, people, refreshSlowly, restore } =
      startLouver(savedColor("red"));

    await people.serve(color, "blue");

    const backup = backUp();

    await changeElsewhere("green");

    const finish = refreshSlowly();

    restore(backup);

    await people.serve(color, "blue");

    await finish();

    await expect(louver.get(color)).resolves.toBe("blue");
  });

  it("keeps the old flags only until the next load, if it ended before the database was restored and changed", async () => {
    const { duringSave, louver, people, refreshSlowly, restore } = startLouver(
      savedColor("red", 9)
    );

    const finishOld = refreshSlowly();

    restore(savedColor("green"));

    duringSave(finishOld);

    await people.serve(color, "blue");

    await louver.refresh();

    await expect(louver.get(color)).resolves.toBe("blue");
  });

  it("does not keep the old flags if the next load ends after the change", async () => {
    const { duringSave, louver, people, refreshSlowly, restore } = startLouver(
      savedColor("red", 9)
    );

    const finishOld = refreshSlowly();
    let finish = atOnce;

    restore(savedColor("green"));

    duringSave(async () => {
      await finishOld();

      finish = refreshSlowly();
    });

    await people.serve(color, "blue");

    await finish();

    await expect(louver.get(color)).resolves.toBe("blue");
  });

  it("does not hide the flags of another process after somebody restored the database", async () => {
    const {
      changeElsewhere,
      duringSave,
      louver,
      people,
      refreshSlowly,
      restore,
    } = startLouver(savedColor("red", 3));

    const finishOld = refreshSlowly();
    let finish = atOnce;

    restore(savedColor("grey"));

    duringSave(async () => {
      await finishOld();

      await changeElsewhere("green");

      finish = refreshSlowly();
    });

    await people.serve(color, "blue");

    await finish();

    await expect(louver.get(color)).resolves.toBe("green");
  });

  it("loads the flags only once more while other changes go on", async () => {
    const { changeElsewhere, duringLoads, louver, people } = startLouver(
      savedColor("red")
    );

    const values: string[] = [];

    duringLoads(["green", "yellow", "white"], async (value) => {
      values.push(value);

      await people.serve(color, "blue");

      await changeElsewhere(value);
    });

    await louver.refresh();

    expect(values).toStrictEqual(["green", "yellow"]);

    await expect(louver.get(color)).resolves.toBe("yellow");
  });

  it("keeps the old flags only until the next load, if somebody restored the database while it started again", async () => {
    const red = savedColor("red");

    const {
      changeElsewhere,
      duringLoads,
      duringNextLoad,
      louver,
      people,
      restore,
    } = startLouver(red);

    duringLoads(["green"], async (value) => {
      await people.serve(color, "blue");

      await changeElsewhere(value);

      duringNextLoad(async () => {
        restore(red);

        await people.serve(color, "blue");
      });
    });

    await louver.refresh();

    await louver.refresh();

    await expect(louver.get(color)).resolves.toBe("blue");
  });

  it("still finds a newer change of another process", async () => {
    const { changeElsewhere, duringSave, louver, people, refreshSlowly } =
      startLouver(savedColor("red"));

    let finish = atOnce;

    duringSave(async () => {
      await changeElsewhere("green");

      finish = refreshSlowly();
    });

    await people.serve(color, "blue");

    await finish();

    await expect(louver.get(color)).resolves.toBe("green");
  });
});
