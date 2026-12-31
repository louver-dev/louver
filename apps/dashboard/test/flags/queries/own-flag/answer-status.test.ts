import { describe, expect, it } from "@effect/vitest";
import { NoFlagSchema } from "@louver/contracts/flag/by-key";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { unasked } from "#dashboard/api/known-items.ts";
import { answerStatus } from "#dashboard/flags/queries/own-flag.ts";

describe("the question about a flag", () => {
  it("still loads when nobody has asked the server about a new flag", () => {
    const answer = NoFlagSchema.make({ version: unasked });

    expect(answerStatus(AsyncResult.success(answer))).toBe("loading");
  });
});
