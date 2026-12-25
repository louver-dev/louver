import { describe, expect, it } from "@effect/vitest";

import {
  current,
  exploreDrafts,
  place,
  saveSwitchedOn,
} from "../../setup/draft-stories.ts";

describe("the drafts of all flags", () => {
  it("keep what the person changed until it is saved or thrown away", () => {
    expect(exploreDrafts().states).toBeGreaterThan(1);
  });

  it("save the changes on top of the revision that the person saw", () => {
    expect(saveSwitchedOn()).toStrictEqual([
      {
        ...place,
        config: { ...current.config, on: true },
        expectedRevision: current.revision,
      },
    ]);
  });
});
