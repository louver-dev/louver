import { describe, expect, it } from "@effect/vitest";
import { LivePartsSchema } from "@louver/contracts/flag/live-parts";
import * as Schema from "effect/Schema";

describe("the parts to watch", () => {
  const project = { part: "project" } as const;
  const segments = { part: "segments" } as const;

  it.each([
    { isValid: true, parts: [project, segments] },
    { isValid: false, parts: [project, segments, project] },
    { isValid: false, parts: [segments, { ...segments, version: "1" }] },
  ])("have each part at most once: $parts", ({ isValid, parts }) => {
    expect(Schema.is(LivePartsSchema)(parts)).toBe(isValid);
  });
});
