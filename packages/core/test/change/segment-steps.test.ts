import { changeSegment } from "@louver/core/change/segment-steps";
import { describe, expect, it } from "vite-plus/test";

import { savedAfter } from "#test/setup/changes.ts";

describe(changeSegment, () => {
  it("creates a segment without users, and changes it later", () => {
    const included = [{ keys: ["ada"], kind: "user" }];

    const saved = savedAfter(
      changeSegment("testers", (segment) => ({ ...segment, included })),
      changeSegment("testers", (segment) => ({ ...segment, name: "Testers" }))
    );

    expect(saved.segments["testers"]).toStrictEqual({
      included,
      description: "",
      excluded: [],
      name: "Testers",
      rules: [],
    });
  });
});
