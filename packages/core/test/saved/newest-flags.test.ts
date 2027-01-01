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
});
