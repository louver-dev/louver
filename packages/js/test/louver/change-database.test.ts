import type { SavedFlags } from "@louver/core/saved";
import { createLouver } from "@louver/js";
import type { FlagDatabase } from "@louver/js";
import { NeverSavedError } from "@louver/js/errors";
import { describe, expect, it, vi } from "vite-plus/test";

import { color } from "#test/setup/any-client.ts";
import { passTime, savedColor, useFakeTime } from "#test/setup/database.ts";
import { createMemory, editor } from "#test/setup/memory.ts";

const load = async () => await Promise.resolve(savedColor("red"));

describe("a change", () => {
  it("is there for the next `get`, and says who changed what and when", async () => {
    vi.useFakeTimers({
      now: new Date("2027-01-01T09:30:00Z"),
      toFake: ["Date"],
    });

    const { changes, database } = createMemory(savedColor("red"));
    const louver = createLouver({ database });

    await louver.get(color);

    await louver.as(editor).serve(color, "blue");

    await expect(louver.get(color)).resolves.toBe("blue");

    expect(changes).toStrictEqual([
      {
        at: new Date("2027-01-01T09:30:00Z"),
        by: "17",
        changed: [{ how: "changed", key: "color", what: "flag" }],
      },
    ]);

    vi.useRealTimers();
  });

  it("does not go to the database when it changes nothing", async () => {
    const { changes, database } = createMemory();
    const louver = createLouver({ database });

    await louver.as(editor).serve(color, "blue");

    await louver.as(editor).serve(color, "blue");

    expect(changes).toHaveLength(1);
  });

  it("stays after an answer of `load` from before the change", async () => {
    const { database } = createMemory(savedColor("red"));
    const late = Promise.withResolvers<SavedFlags>();
    let answer: () => Promise<SavedFlags | undefined> = database.load;

    const louver = createLouver({
      database: { load: async () => await answer(), save: database.save },
    });

    await louver.get(color);

    answer = async () => await late.promise;

    const refreshed = louver.refresh();

    answer = database.load;

    await louver.as(editor).serve(color, "blue");

    late.resolve(savedColor("red"));

    await refreshed;

    await expect(louver.get(color)).resolves.toBe("blue");
  });

  it("stays as it was when `save` changes the object that it gets", async () => {
    const { database } = createMemory(savedColor("red"));

    const louver = createLouver({
      database: {
        load: database.load,
        save: async (next, change) => {
          const isStored = await database.save(next, change);

          Object.assign(next, { _id: 1, flags: {} });

          return isStored;
        },
      },
    });

    await louver.get(color);

    await louver.as(editor).serve(color, "blue");

    await expect(louver.get(color)).resolves.toBe("blue");
  });

  it("shows what another server changed, also if there is nothing left to change", async () => {
    const { changes, database } = createMemory(savedColor("red"));
    const louver = createLouver({ database });

    await louver.get(color);

    await createLouver({ database }).as(editor).serve(color, "blue");

    await louver.as(editor).serve(color, "blue");

    await expect(louver.get(color)).resolves.toBe("blue");

    expect(changes).toHaveLength(1);
  });

  it("waits for the change before it in the same process, so the last one wins", async () => {
    const { database } = createMemory(savedColor("red"));
    let saves = 0;

    const people = createLouver({
      database: {
        load: database.load,
        save: async (next, change) => {
          saves += 1;

          return await database.save(next, change);
        },
      },
    }).as(editor);

    await Promise.all([
      people.serve(color, "green"),
      people.serve(color, "blue"),
    ]);

    await expect(createLouver({ database }).get(color)).resolves.toBe("blue");

    expect(saves).toBe(2);
  });

  it("waits for a long queue, so the last one still wins", async () => {
    useFakeTime();

    const { database } = createMemory(savedColor("red"));

    const people = createLouver({
      database: {
        load: database.load,
        save: async (next, change) => {
          await vi.advanceTimersByTimeAsync(1000);

          return await database.save(next, change);
        },
      },
    }).as(editor);

    await Promise.all(
      Array.from({ length: 45 }, async (_, index) => {
        await people.serve(color, `color-${index}`);
      })
    );

    await expect(createLouver({ database }).get(color)).resolves.toBe(
      "color-44"
    );
  });

  it("does not wait forever for a change that the platform stopped, and the next ones wait only once", async () => {
    useFakeTime();

    const { database } = createMemory(savedColor("red"));
    const stopped = Promise.withResolvers<boolean>().promise;

    const store: FlagDatabase = {
      load: database.load,
      save: async () => await stopped,
    };

    const people = createLouver({ database: store }).as(editor);

    void people.serve(color, "green");

    await passTime(1);

    vi.clearAllTimers();

    Object.assign(store, { save: database.save });

    const changes = [people.serve(color, "blue"), people.serve(color, "pink")];

    await passTime(31);

    await Promise.all(changes);

    await expect(createLouver({ database }).get(color)).resolves.toBe("pink");
  });

  it("arrives in the end, also if another server is faster ten times", async () => {
    useFakeTime();

    const { changes, database } = createMemory(savedColor("red"));
    const other = createLouver({ database }).as(editor);
    const faster = Array.from({ length: 10 }, (_, index) => `color-${index}`);

    const louver = createLouver({
      database: {
        load: database.load,
        save: async (next, change) => {
          await Promise.all(
            faster.splice(0, 1).map(async (value) => {
              await other.serve(color, value);
            })
          );

          return await database.save(next, change);
        },
      },
    });

    const change = louver.as(editor).serve(color, "blue");

    await passTime(5);

    await change;

    await expect(louver.get(color)).resolves.toBe("blue");

    expect(changes).toHaveLength(11);
  });
});

describe("a `save` that does not work", () => {
  it.each([
    {
      error: new NeverSavedError(),
      save: async () => await Promise.resolve(false),
    },
    {
      error: new Error(
        "`save` did not answer for 30 seconds. Nobody knows whether it stored the change"
      ),
      save: async () => await Promise.withResolvers<boolean>().promise,
    },
    {
      error: new Error("connection lost"),
      save: async () => await Promise.reject(new Error("connection lost")),
    },
    {
      error: new TypeError(
        "`save` has to return true or false, but it returned something else. The change may be stored already"
      ),
      save: vi.fn<() => Promise<boolean>>(),
    },
  ])("fails with $error.message", async ({ error, save }) => {
    useFakeTime();

    const louver = createLouver({ database: { load, save } });

    const change = Promise.allSettled([louver.as(editor).serve(color, "blue")]);

    await passTime(60);

    await expect(change).resolves.toStrictEqual([
      { reason: error, status: "rejected" },
    ]);

    await expect(louver.get(color)).resolves.toBe("red");
  });

  it("gives up after six tries, also if it stores the flags each time", async () => {
    const { changes, database } = createMemory(savedColor("red"));

    const louver = createLouver({
      database: {
        load: database.load,
        save: async (next, change) => {
          await database.save(next, change);

          return false;
        },
      },
    });

    const tagged = louver.as(editor).changeFlag(color, (flag) => ({
      ...flag,
      tags: [...flag.tags, `tag-${flag.tags.length}`],
    }));

    await expect(tagged).rejects.toThrow(NeverSavedError);

    expect(changes).toHaveLength(6);
  });

  it("gives up if two servers store the flags and get `false` each time", async () => {
    useFakeTime();

    const { changes, database } = createMemory(savedColor("red"));

    const add = async (tag: string) => {
      const louver = createLouver({
        database: {
          load: database.load,
          save: async (next, change) => {
            await database.save(next, change);

            return false;
          },
        },
      });

      await louver.as(editor).changeFlag(color, (flag) => ({
        ...flag,
        description: `${flag.description}${tag}`,
      }));
    };

    const added = Promise.allSettled([add("a"), add("b")]);

    await passTime(60);

    await expect(added).resolves.toStrictEqual([
      { reason: new NeverSavedError(), status: "rejected" },
      { reason: new NeverSavedError(), status: "rejected" },
    ]);

    expect(changes.length).toBeLessThanOrEqual(100);
  });

  it("gives up if `load` reads two copies that are behind", async () => {
    useFakeTime();

    let version = 1;

    const louver = createLouver({
      database: {
        save: async () => await Promise.resolve(false),
        load: async () => {
          version = 3 - version;

          return await Promise.resolve(savedColor("red", version));
        },
      },
    });

    const change = Promise.allSettled([louver.as(editor).serve(color, "blue")]);

    await passTime(5);

    await expect(change).resolves.toStrictEqual([
      { reason: new NeverSavedError(), status: "rejected" },
    ]);
  });

  it("does not stop the next change", async () => {
    const { database } = createMemory(savedColor("red"));
    const errors = [new Error("connection lost")];

    const louver = createLouver({
      database: {
        load: database.load,
        save: async (next, change) => {
          AbortSignal.any(
            errors.splice(0).map((error) => AbortSignal.abort(error))
          ).throwIfAborted();

          return await database.save(next, change);
        },
      },
    });

    const people = louver.as(editor);

    await expect(
      Promise.allSettled([
        people.serve(color, "green"),
        people.serve(color, "blue"),
      ])
    ).resolves.toMatchObject([{ status: "rejected" }, { status: "fulfilled" }]);

    await expect(louver.get(color)).resolves.toBe("blue");
  });
});
