import { createLouver } from "@louver/js";
import { describe, expect, it, vi } from "vite-plus/test";

import { color } from "#test/setup/any-client.ts";
import { passTime, savedColor, useFakeTime } from "#test/setup/database.ts";
import { save } from "#test/setup/memory.ts";

class FlagStore {
  readonly #saved = savedColor("red");

  async load() {
    return await Promise.resolve(this.#saved);
  }

  readonly save = save;
}

const loadProxy = async () =>
  await Promise.resolve(new Proxy(savedColor("blue"), {}));

const failWith = (reason: Error | { readonly code: string }) => ({
  save,
  load: async () => {
    AbortSignal.abort(reason).throwIfAborted();

    return await Promise.resolve(savedColor("red"));
  },
});

describe(createLouver, () => {
  it.each([undefined, null])(
    "has the default values while the database returns %s",
    async (nothing) => {
      const onError = vi.fn<() => void>();

      const load = async () => await Promise.resolve(nothing);

      const louver = createLouver({ database: { load, save }, onError });

      await expect(louver.get(color)).resolves.toBe("grey");

      expect(onError).not.toHaveBeenCalled();
    }
  );

  it("works with an object of a class, and with a proxy around the flags", async () => {
    const store = createLouver({ database: new FlagStore() });

    const proxied = createLouver({ database: { save, load: loadProxy } });

    await expect(store.get(color)).resolves.toBe("red");

    await expect(proxied.get(color)).resolves.toBe("blue");
  });

  it("answers when `load` itself reads a flag", async () => {
    let loads = 0;

    const louver = createLouver({
      database: {
        save,
        load: async () => {
          loads += 1;

          await louver.get(color);

          return savedColor("red");
        },
      },
    });

    await expect(louver.get(color)).resolves.toBe("red");

    expect(loads).toBe(1);
  });

  it.each([
    { options: {}, seconds: 5 },
    { options: { refreshSeconds: 60 }, seconds: 60 },
    { options: { refreshSeconds: 0.1 }, seconds: 0.1 },
  ])(
    "loads again after $seconds seconds with $options",
    async ({ options, seconds }) => {
      useFakeTime();

      let loads = 0;

      const load = async () => {
        loads += 1;

        await Promise.resolve();
      };

      const louver = createLouver({ database: { load, save }, ...options });

      await louver.get(color);

      await passTime(seconds - 0.1);

      await louver.get(color);

      expect(loads).toBe(1);

      await passTime(0.1);

      await louver.get(color);

      expect(loads).toBe(2);
    }
  );

  it.each([Number.NaN, -1])(
    "refuses %s as `refreshSeconds`",
    (refreshSeconds) => {
      const load = vi.fn<() => Promise<object>>();

      expect(() =>
        createLouver({ database: { load, save }, refreshSeconds })
      ).toThrow("`refreshSeconds` has to be a number of 0 or more");
    }
  );

  it("leaves no timer behind, so that a script can end", async () => {
    useFakeTime();

    const load = vi.fn<() => Promise<object>>();

    await createLouver({ database: { load, save } }).get(color);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("gives each load to `waitUntil`, so that a platform keeps it alive", async () => {
    const answer = Promise.withResolvers<object>();
    const work: Promise<void>[] = [];

    const louver = createLouver({
      database: { save, load: async () => await answer.promise },
      waitUntil: (load) => {
        work.push(load);
      },
    });

    const value = louver.get(color);

    expect(work).toHaveLength(1);

    answer.resolve(savedColor("red"));

    await Promise.all(work);

    await expect(value).resolves.toBe("red");
  });
});

describe("an error of the database", () => {
  it("goes to `onError`, with everything that the app threw", async () => {
    const errors: Error[] = [];
    const onError = (error: Error) => errors.push(error);
    const lost = new Error("connection lost");
    const answer = { code: "28P01" };

    await createLouver({ database: failWith(lost), onError }).get(color);

    await createLouver({ database: failWith(answer), onError }).get(color);

    expect(errors).toStrictEqual([
      lost,
      new Error("`load` failed", { cause: answer }),
    ]);
  });

  it("does not repeat the load, also if nobody can read the error", async () => {
    const { proxy, revoke } = Proxy.revocable(new Error("connection lost"), {});
    let loads = 0;

    revoke();

    const load = async () => {
      loads += 1;

      return await Promise.reject(proxy);
    };

    const louver = createLouver({ database: { load, save } });

    await expect(louver.get(color)).resolves.toBe("grey");

    expect(loads).toBe(1);
  });

  it("is a warning in the console without `onError`, and if `onError` fails", async () => {
    const warn = vi.spyOn(console, "warn");

    const lost = Object.assign(new Error("No row for ada@example.com"), {
      code: "42P01",
      params: ["ada@example.com"],
    });

    const onError = () => {
      throw lost;
    };

    const database = failWith(lost);

    await expect(createLouver({ database }).get(color)).resolves.toBe("grey");

    await createLouver({ database, onError }).get(color);

    await createLouver({
      database,
      onError: async () => {
        await Promise.reject(lost);
      },
    }).get(color);

    const warnings = warn.mock.calls.map((parts) =>
      parts.join(" ").replaceAll(/^ +at .+\n/gmu, "")
    );

    const place = "Louver has a problem with the flags from the database:";

    const hint =
      "The message is missing here, because it can contain data of users. To see the whole error,";

    const failed = `${place} \`onError\` failed\nCaused by Error with the code 42P01\n${hint} catch it in your \`onError\`.`;

    expect(warnings).toStrictEqual([
      `${place} Error with the code 42P01\n${hint} pass \`onError\`, and log it there.`,
      failed,
      failed,
    ]);
  });

  it("is a warning without data of users, also if `onError` changes the message", async () => {
    const warn = vi.spyOn(console, "warn");

    const database = { load: async () => await Promise.resolve([1n]), save };

    await createLouver({
      database,
      onError: (error) => {
        error.message = "No row for ada@example.com";

        throw error;
      },
    }).get(color);

    const [warning = []] = warn.mock.calls;

    expect(warning.join(" ")).toContain(
      "Caused by `load` returned something that is not JSON"
    );

    expect(warning.join(" ")).not.toContain("ada@example.com");
  });

  it("keeps an async `onError` alive, for example while it sends a report", async () => {
    const sent = Promise.withResolvers<undefined>();
    const work: Promise<void>[] = [];

    await createLouver({
      database: failWith(new Error("connection lost")),
      onError: async () => {
        await sent.promise;
      },
      waitUntil: (promise) => {
        work.push(promise);
      },
    }).get(color);

    const all = Promise.all(work);

    await expect(Promise.race([all, Promise.resolve("waiting")])).resolves.toBe(
      "waiting"
    );

    sent.resolve(undefined);

    await all;

    expect(work).toHaveLength(2);
  });

  it("also goes there when `waitUntil` throws, and `get` still answers", async () => {
    const onError = vi.fn<(error: Error) => void>();
    const illegal = new TypeError("Illegal invocation");

    const louver = createLouver({
      onError,
      database: {
        save,
        load: async () => await Promise.resolve(savedColor("red")),
      },
      waitUntil: () => {
        throw illegal;
      },
    });

    await expect(louver.get(color)).resolves.toBe("red");

    expect(onError.mock.calls).toStrictEqual([
      [new Error("`waitUntil` failed", { cause: illegal })],
    ]);
  });
});
