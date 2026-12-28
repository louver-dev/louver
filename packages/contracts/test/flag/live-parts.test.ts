import { describe, expect, it } from "@effect/vitest";
import { LivePartsSchema } from "@louver/contracts/flag/live-parts";
import * as Schema from "effect/Schema";

describe("the parts to watch", () => {
  const flags = { part: "flags" } as const;
  const segments = { part: "segments" } as const;

  it.each([
    { isValid: true, parts: [flags, segments] },
    { isValid: false, parts: [flags, segments, flags] },
    { isValid: false, parts: [flags, { ...flags, version: "1" }] },
  ])("have each part at most once: $parts", ({ isValid, parts }) => {
    expect(Schema.is(LivePartsSchema)(parts)).toBe(isValid);
  });
});
