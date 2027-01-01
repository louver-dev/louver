import { isSame } from "@louver/core/is-same";
import { describe, expect, it } from "vite-plus/test";

describe(isSame, () => {
  it.each([
    { left: { plan: 1, size: [2] }, right: { size: [2], plan: 1 }, same: true },
    { left: { plan: 1 }, right: { plan: 2 }, same: false },
    {
      left: { plan: [{ size: 1 }] },
      right: { plan: [{ size: 2 }] },
      same: false,
    },
    {
      left: Object.fromEntries([["plan", undefined]]),
      right: { size: 1 },
      same: false,
    },
    { left: { plan: new Date(0) }, right: { plan: new Date(0) }, same: false },
  ])("says $same for $left and $right", ({ left, right, same }) => {
    expect(isSame<object>(left, right)).toBe(same);
  });
});
