import { nothingSaved } from "@louver/core/saved";
import { keepNewest } from "@louver/core/saved/newest-flags";
import { describe, expect, it, vi } from "vite-plus/test";

import { savedAfter, serveColor } from "#test/setup/changes.ts";

const red = { ...savedAfter(serveColor("red")), version: 9 };

describe(keepNewest, () => {
  it("does not take a copy of the same flags for a change", () => {
    const time = { now: 0 };
    const listener = vi.fn<() => void>();
    const { listen, saved, startLoad } = keepNewest(() => time.now);

    listen(listener);

    startLoad()(red);

    time.now = 29_000;

    startLoad()(structuredClone(red));

    expect(listener).toHaveBeenCalledTimes(1);

    time.now = 31_000;

    expect(startLoad()(nothingSaved)).toBe("newest");

    expect(saved()).toStrictEqual(nothingSaved);
  });

  it("has the newest flags after the second load, if a change ended during the first", () => {
    const { confirm, saved, startLoad } = keepNewest(() => 0);
    const finish = startLoad();

    confirm(red);

    const green = { ...savedAfter(serveColor("green")), version: 10 };

    expect(finish(green)).toBe("again");

    expect(finish(green)).toBe("newest");

    expect(saved()).toStrictEqual(green);
  });

  it("accepts an older version when the clock went back, for example after a restore", () => {
    const time = { now: 100_000 };
    const { saved, startLoad } = keepNewest(() => time.now);

    startLoad()(red);

    time.now = 0;

    expect(startLoad()(nothingSaved)).toBe("newest");

    expect(saved()).toStrictEqual(nothingSaved);
  });
});
