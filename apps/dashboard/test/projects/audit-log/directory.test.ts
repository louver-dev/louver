import { describe, expect, it } from "@effect/vitest";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { missingFlag } from "#test/projects/audit-log-logic.ts";
import { production } from "#test/setup/kiosk.ts";

const names = { environments: [production], flags: [], segments: [] };

describe("a flag that no list has", () => {
  it("counts as deleted only after the names have loaded", () => {
    expect(missingFlag(() => AsyncResult.initial(true))).toBe("unknown");

    expect(
      missingFlag(() => AsyncResult.success(names, { waiting: true }))
    ).toBe("unknown");

    expect(missingFlag(() => AsyncResult.success(names))).toBe("gone");
  });
});
