import { createLouver } from "@louver/js";
import { describe, expect, it, vi } from "vite-plus/test";

import { color } from "#test/setup/any-client.ts";
import { passTime, savedColor, startLouver } from "#test/setup/database.ts";

const slow = () => Promise.withResolvers<object>();

describe(createLouver, () => {
  it("loads the flags once for many users at the same time", async () => {
    const first = slow();
    const { loads, louver } = startLouver(first.promise);
    const values = Promise.all([louver.get(color), louver.get(color)]);

    first.resolve(savedColor("red"));

    await expect(values).resolves.toStrictEqual(["red", "red"]);

    expect(loads()).toBe(1);
  });

  it("answers at once with the flags it has, and loads newer ones in the background", async () => {
    const second = slow();
    const { louver } = startLouver(savedColor("red"), second.promise);

    await louver.get(color);

    await passTime(6);

    await expect(louver.get(color)).resolves.toBe("red");

    second.resolve(savedColor("blue", 2));

    await passTime(0);

    await expect(louver.get(color)).resolves.toBe("blue");
  });

  it("waits for newer flags when nobody asked for a long time, but only for a second", async () => {
    const second = slow();

    const { louver } = startLouver(
      savedColor("red"),
      second.promise,
      slow().promise
    );

    await louver.get(color);

    await passTime(66);

    const newer = louver.get(color);

    await passTime(0.9);

    second.resolve(savedColor("blue", 2));

    await expect(newer).resolves.toBe("blue");

    await passTime(66);

    const old = louver.get(color);

    await passTime(1);

    await expect(old).resolves.toBe("blue");
  });

  it("waits five seconds for a database that hangs, but only once", async () => {
    const { louver } = startLouver(slow().promise);
    const first = louver.get(color);

    await passTime(4.9);

    await expect(
      Promise.race([first, Promise.resolve("waiting")])
    ).resolves.toBe("waiting");

    await passTime(0.1);

    await expect(first).resolves.toBe("grey");

    await expect(louver.get(color)).resolves.toBe("grey");
  });

  it("reports a database that hangs after thirty seconds, and asks it again later", async () => {
    const { loads, louver, onError } = startLouver(
      slow().promise,
      savedColor("red")
    );

    void louver.get(color);

    await passTime(30);

    expect(onError.mock.calls).toStrictEqual([
      [new Error("`load` did not answer for 30 seconds")],
    ]);

    expect(loads()).toBe(1);

    await passTime(6);

    await louver.get(color);

    await passTime(0);

    await expect(louver.get(color)).resolves.toBe("red");
  });

  it("loads again when the process slept during a load", async () => {
    const { louver } = startLouver(slow().promise, savedColor("red"));

    void louver.get(color);

    vi.setSystemTime(Date.now() + 3_600_000);

    await expect(louver.get(color)).resolves.toBe("red");
  });

  it("loads again in `refresh` when the process slept during a load", async () => {
    const { louver } = startLouver(slow().promise, savedColor("red"));

    void louver.get(color);

    vi.setSystemTime(Date.now() + 3_600_000);

    await louver.refresh();

    await expect(louver.get(color)).resolves.toBe("red");
  });

  it("loads again when the clock of the computer went back", async () => {
    const { louver } = startLouver(savedColor("red"), savedColor("blue", 2));

    await louver.get(color);

    vi.setSystemTime(Date.now() - 3_600_000);

    await expect(louver.get(color)).resolves.toBe("blue");
  });

  it("does not start a third load when the first one answers during the second", async () => {
    const late = slow();
    const { loads, louver } = startLouver(late.promise, slow().promise);

    void louver.get(color);

    vi.setSystemTime(Date.now() + 40_000);

    void louver.get(color);

    late.resolve(savedColor("red"));

    await passTime(0);

    void louver.get(color);

    expect(loads()).toBe(2);
  });

  it("keeps the flags when the database has damaged ones, and says what is wrong", async () => {
    const { louver, onError } = startLouver(
      savedColor("red"),
      Promise.resolve({ ...savedColor("blue", 2), version: "2" })
    );

    await louver.get(color);

    await louver.refresh();

    await expect(louver.get(color)).resolves.toBe("red");

    expect(onError.mock.calls).toMatchObject([
      [
        {
          message:
            "Louver cannot read the saved flags:\n  version is not a whole number of 0 or more",
          name: "DamagedFlagsError",
        },
      ],
    ]);
  });

  it("says when the database returns something that is not JSON", async () => {
    const { louver, onError } = startLouver(
      Promise.resolve({ ...savedColor("blue"), version: 1n })
    );

    await louver.refresh();

    expect(onError.mock.calls).toMatchObject([
      [{ message: "`load` returned something that is not JSON" }],
    ]);
  });

  it("ignores an older version for thirty seconds, because a copy of the database can be behind", async () => {
    const { louver } = startLouver(savedColor("blue", 2), savedColor("red", 1));

    await louver.get(color);

    await passTime(29);

    await louver.refresh();

    await expect(louver.get(color)).resolves.toBe("blue");

    await passTime(2);

    await louver.refresh();

    await expect(louver.get(color)).resolves.toBe("red");
  });

  it("sees other flags with the same version, for example after somebody restored a backup", async () => {
    const { louver } = startLouver(savedColor("red"), savedColor("blue"));

    await louver.get(color);

    await louver.refresh();

    await expect(louver.get(color)).resolves.toBe("blue");
  });

  it("sees a change in an object that the app returns every time, and refuses it when it is damaged", async () => {
    const saved = savedColor("red");
    const { louver, onError } = startLouver(saved);

    await louver.get(color);

    Object.assign(saved.flags, savedColor("blue").flags);

    await louver.refresh();

    await expect(louver.get(color)).resolves.toBe("blue");

    Object.assign(saved.flags, savedColor("green").flags);

    Object.assign(saved, { version: -1 });

    await louver.refresh();

    await expect(louver.get(color)).resolves.toBe("blue");

    expect(onError.mock.calls).toMatchObject([[{ name: "DamagedFlagsError" }]]);
  });

  it("finds a change in `refresh` that happened after the last load started", async () => {
    const first = slow();
    const { louver } = startLouver(first.promise, savedColor("blue", 2));

    void louver.get(color);

    const refreshed = louver.refresh();

    first.resolve(savedColor("red"));

    await refreshed;

    await expect(louver.get(color)).resolves.toBe("blue");
  });

  it("answers at once after a `refresh` at the start, also if the next load hangs", async () => {
    const { louver } = startLouver(savedColor("red"), slow().promise);

    await louver.refresh();

    await louver.get(color);

    await passTime(6);

    await expect(louver.get(color)).resolves.toBe("red");
  });

  it("ignores the answer of a load that was too late", async () => {
    const [late, failing] = [slow(), slow()];

    const { louver, onError } = startLouver(
      late.promise,
      failing.promise,
      savedColor("blue", 2)
    );

    void louver.get(color);

    vi.setSystemTime(Date.now() + 40_000);

    void louver.get(color);

    vi.setSystemTime(Date.now() + 40_000);

    await expect(louver.get(color)).resolves.toBe("blue");

    late.resolve(savedColor("red", 3));

    failing.reject(new Error("connection lost"));

    await passTime(0);

    await expect(louver.get(color)).resolves.toBe("blue");

    expect(onError).not.toHaveBeenCalled();
  });

  it("reports a load that hangs, also if the process is busy when its time is up", async () => {
    const { loads, louver, onError } = startLouver(slow().promise);

    void louver.get(color);

    vi.setSystemTime(Date.now() + 30_000);

    await passTime(0);

    void louver.get(color);

    await passTime(30);

    expect(onError.mock.calls).toStrictEqual([
      [new Error("`load` did not answer for 30 seconds")],
    ]);

    expect(loads()).toBe(1);
  });
});
