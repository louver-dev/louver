import { describe, expect, it } from "@effect/vitest";

import { emptyList, whatIsLeft } from "../../setup/draft-stories.ts";

describe("a draft of a flag that is not in the list", () => {
  it("is out of sight when the list has arrived", () => {
    expect(whatIsLeft("flags", ...emptyList("arrived")).isLost).toBe(true);
  });

  it("stays while the tab connects again, because the flag can be new", () => {
    expect(whatIsLeft("flags", ...emptyList("reconnecting")).isLost).toBe(
      false
    );
  });
});
