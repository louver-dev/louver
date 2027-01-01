import { createLouver } from "@louver/js";
import { describe, expect, it } from "vite-plus/test";

import { color } from "#test/setup/any-client.ts";
import { passTime, savedColor, useFakeTime } from "#test/setup/database.ts";
import { admin } from "#test/setup/handler/shop.ts";
import { createMemory, editor } from "#test/setup/memory.ts";

const before = savedColor("red");

const startBlue = async () => {
  const main = createMemory(before);
  const reads = { from: main };
  const writes = { to: main };

  const louver = createLouver({
    database: {
      load: async () => await reads.from.database.load(),
      save: async (next, change) => await writes.to.database.save(next, change),
    },
  });

  const people = louver.as(editor);

  await people.serve(color, "blue");

  return {
    louver,
    main,
    reads,
    writes,
    goBack: async () => {
      await people.changeFlag(color, () => before.flags.color);
    },
    people: louver.as(admin),
  };
};

describe("a change with a slow `save`", () => {
  it("does not hide the newer flags that `refresh` loaded in the meantime", async () => {
    const { database } = createMemory(before);
    const other = createLouver({ database }).as(editor);

    const louver = createLouver({
      database: {
        load: database.load,
        save: async (next, change) => {
          const isStored = await database.save(next, change);

          await other.serve(color, "green");

          await louver.refresh();

          return isStored;
        },
      },
    });

    await louver.as(editor).serve(color, "blue");

    await expect(louver.get(color)).resolves.toBe("green");
  });
});

describe("a change, if `load` returns older flags than before", () => {
  it("arrives as soon as the copy of the database has the newer ones", async () => {
    useFakeTime();

    const { goBack, louver, main, reads } = await startBlue();

    reads.from = createMemory(before);

    const change = goBack();

    await passTime(0.1);

    reads.from = main;

    await passTime(1);

    await change;

    expect(main.saved()?.version).toBe(3);

    await expect(louver.get(color)).resolves.toBe("red");
  });

  it("fails if they stay older and already look like after the change", async () => {
    const { goBack, main, reads } = await startBlue();

    reads.from = createMemory(before);

    await expect(goBack()).rejects.toThrow("older flags than before");

    expect(main.saved()?.version).toBe(2);
  });

  it("deletes an SDK key that they do not have yet", async () => {
    useFakeTime();

    const { main, people, reads } = await startBlue();

    await people.createSdkKey({ kind: "client", name: "Web" });

    const { sdkKeys } = await people.read();

    const [id] = Object.keys(sdkKeys);

    reads.from = createMemory(before);

    const change = people.deleteSdkKey(String(id));

    await passTime(0.1);

    reads.from = main;

    await passTime(1);

    await change;

    expect(main.saved()?.sdkKeys).toStrictEqual({});
  });

  it("fails if it does not fit to them, and they stay older", async () => {
    const { people, reads } = await startBlue();

    reads.from = createMemory(before);

    await expect(people.deleteSdkKey("unknown")).rejects.toThrow(
      "has no SDK key with this id"
    );
  });

  it("arrives at once after somebody restored an older state", async () => {
    const { louver, people, reads, writes } = await startBlue();

    const restored = createMemory();

    reads.from = restored;

    writes.to = restored;

    await people.serve(color, "green");

    expect(restored.changes).toHaveLength(1);

    await expect(louver.get(color)).resolves.toBe("green");
  });
});
