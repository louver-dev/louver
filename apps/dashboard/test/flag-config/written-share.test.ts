import { describe, expect, it } from "@effect/vitest";
import * as Result from "effect/Result";

import { readShare } from "../../src/flag-config/written-share.ts";

describe(readShare, () => {
  it.each([
    { share: Result.succeed(12_500), text: "12,5" },
    { share: Result.succeed(33_333), text: " 33.333 " },
    { share: Result.succeed(0), text: "0" },
    { share: Result.succeed(100_000), text: "100" },
    { share: Result.fail("tooMuch"), text: "100.001" },
    { share: Result.fail("tooExact"), text: "33.3333" },
    { share: Result.fail("notANumber"), text: "-1" },
    { share: Result.fail("notANumber"), text: "" },
    { share: Result.fail("notANumber"), text: "ten" },
  ])("reads $text", ({ share, text }) => {
    expect(readShare(text)).toStrictEqual(share);
  });
});
